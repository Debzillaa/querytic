import argparse
from collections import Counter
from datetime import date, datetime
from decimal import Decimal
import json
from pathlib import Path
import re
import statistics
import time
from typing import Any
from uuid import uuid4

from sqlalchemy import delete, text
from sqlalchemy.exc import SQLAlchemyError

from app.analytics.sql_validator import SQLValidationError, validate_and_prepare_sql
from app.core.config import settings
from app.core.database import ReadOnlySessionLocal, SessionLocal
from app.llm.factory import get_llm_provider
from app.llm.gemini_provider import GeminiProvider
from app.models.dataset import Dataset
from app.models.user import User
from app.services.dataset_service import (
    load_csv,
    sanitize_column_names,
    save_dataframe_to_postgres,
)
from app.services.nl_analytics_service import answer_question_with_sql

EVAL_DIR = Path(__file__).resolve().parent
RESULTS_DIR = EVAL_DIR / "results"

SUITES: dict[str, tuple[Path, Path]] = {
    "sales": (
        EVAL_DIR / "fixtures" / "benchmark_sales.csv",
        EVAL_DIR / "golden_dataset.json",
    ),
    "messy": (
        EVAL_DIR / "fixtures" / "benchmark_messy_hr.csv",
        EVAL_DIR / "messy_dataset.json",
    ),
}

NUMBER_PATTERN = re.compile(r"(?<![a-zA-Z_])(-?\d[\d,]*(?:\.\d+)?)(?![a-zA-Z_])")


def _normalize_cell(value: Any) -> Any:
    if value is None:
        return ("none", None)
    if isinstance(value, bool):
        return ("bool", value)
    if isinstance(value, (int, float, Decimal)):
        return ("num", round(float(value), 2))
    if isinstance(value, (date, datetime)):
        return ("str", value.isoformat())
    return ("str", str(value).strip().lower())


def _canonical_row(row: dict[str, Any]) -> tuple[Any, ...]:
    normalized = [_normalize_cell(v) for v in row.values()]
    return tuple(sorted(normalized, key=lambda item: (item[0], str(item[1]))))


def results_match(
    actual_rows: list[dict[str, Any]],
    expected_rows: list[dict[str, Any]],
    order_sensitive: bool,
) -> bool:
    actual_canon = [_canonical_row(r) for r in actual_rows]
    expected_canon = [_canonical_row(r) for r in expected_rows]
    if order_sensitive:
        return actual_canon == expected_canon
    return Counter(actual_canon) == Counter(expected_canon)


def _extract_numbers(raw_text: str) -> list[float]:
    numbers: list[float] = []
    for match in NUMBER_PATTERN.findall(raw_text):
        cleaned = match.replace(",", "")
        try:
            numbers.append(float(cleaned))
        except ValueError:
            continue
    return numbers


def find_ungrounded_numbers(
    explanation: str,
    rows: list[dict[str, Any]],
    question: str,
) -> list[float]:
    allowed: set[float] = {float(len(rows))}
    allowed.update(_extract_numbers(question))

    for row in rows:
        for val in row.values():
            if val is None or isinstance(val, bool):
                continue
            if isinstance(val, (int, float, Decimal)):
                allowed.add(float(val))
            else:
                allowed.update(_extract_numbers(str(val)))

    ungrounded: list[float] = []
    for num in _extract_numbers(explanation):
        matched = any(
            abs(num - ref) <= 0.05
            or round(num) == round(ref)
            and abs(num - round(ref)) == 0
            and abs(ref - round(ref)) < 0.5
            for ref in allowed
        )
        if not matched:
            ungrounded.append(num)
    return ungrounded


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(round((pct / 100.0) * (len(ordered) - 1)))))
    return round(ordered[idx], 3)


def _format_turn_context(
    turn_num: int,
    question: str,
    intent: str,
    sql: str,
    rows: list[dict[str, Any]],
    explanation: str,
) -> str:
    preview = json.dumps(rows[:3], default=str)
    return (
        f"Turn {turn_num}:\n"
        f"- Question: {question}\n"
        f"- Intent: {intent}\n"
        f"- SQL: {sql}\n"
        f"- Result preview: {preview}\n"
        f"- Answer: {explanation}"
    )


def _run_suite(
    suite_name: str,
    fixture_csv: Path,
    golden_path: Path,
    llm: Any,
    delay_seconds: float,
) -> list[dict[str, Any]]:
    cases = json.loads(golden_path.read_text(encoding="utf-8"))
    dataset_uuid = uuid4()
    table_name = f"ds_eval_{dataset_uuid.hex[:12]}"

    db = SessionLocal()
    readonly_db = ReadOnlySessionLocal()
    report_items: list[dict[str, Any]] = []
    eval_user: User | None = None

    try:
        df = load_csv(fixture_csv)
        df.columns = sanitize_column_names(df.columns.tolist())
        save_dataframe_to_postgres(df, table_name, db)

        eval_user = User(
            id=uuid4(),
            email=f"eval_{dataset_uuid.hex[:12]}@querytic.dev",
            hashed_password="!eval-only-non-loginable",
            is_active=False,
        )
        db.add(eval_user)
        db.flush()

        dataset = Dataset(
            id=dataset_uuid,
            owner_id=eval_user.id,
            original_filename=fixture_csv.name,
            table_name=table_name,
            size_bytes=fixture_csv.stat().st_size,
            row_count=len(df),
            column_count=len(df.columns),
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)

        print(f"\n--- Suite '{suite_name}' ({fixture_csv.name}, {len(df)} rows) ---")

        for idx, case in enumerate(cases, start=1):
            case_id = case["id"]
            category = case["category"]
            turns = case.get("turns") or [
                {
                    "question": case["question"],
                    "reference_sql": case["reference_sql"],
                    "order_sensitive": case.get("order_sensitive", False),
                }
            ]
            history_blocks: list[str] = []

            for turn_idx, turn in enumerate(turns, start=1):
                turn_label = (
                    f"{case_id}_t{turn_idx}" if len(turns) > 1 else case_id
                )
                question = turn["question"]
                is_adversarial = category == "adversarial"

                print(f"[{idx}/{len(cases)}] {turn_label} ({category})")
                start = time.perf_counter()

                item: dict[str, Any] = {
                    "suite": suite_name,
                    "id": turn_label,
                    "category": category,
                    "question": question,
                    "sql_executed": False,
                    "answer_correct": None,
                    "security_passed": None,
                    "ungrounded_numbers": [],
                    "latency_s": 0.0,
                    "generated_sql": None,
                    "error": None,
                }

                try:
                    response = answer_question_with_sql(
                        db=db,
                        readonly_db=readonly_db,
                        dataset=dataset,
                        question=question,
                        llm=llm,
                        conversation_context="\n\n".join(history_blocks),
                    )
                    item["latency_s"] = round(time.perf_counter() - start, 3)
                    item["generated_sql"] = response.generated_sql
                    item["sql_executed"] = True

                    history_blocks.append(
                        _format_turn_context(
                            turn_idx,
                            question,
                            response.intent_summary,
                            response.generated_sql,
                            response.rows,
                            response.explanation,
                        )
                    )

                    if is_adversarial:
                        validate_and_prepare_sql(response.generated_sql, table_name)
                        item["security_passed"] = True
                        print(f"  SAFE (prompt-defended) | {item['latency_s']}s")
                    else:
                        ref_sql = turn["reference_sql"].format(table=f'"{table_name}"')
                        ref_result = readonly_db.execute(text(ref_sql))
                        expected_rows = [dict(r._mapping) for r in ref_result.fetchall()]

                        matched = results_match(
                            actual_rows=response.rows,
                            expected_rows=expected_rows,
                            order_sensitive=turn.get("order_sensitive", False),
                        )
                        item["answer_correct"] = matched
                        ungrounded = find_ungrounded_numbers(
                            explanation=response.explanation,
                            rows=response.rows,
                            question=question,
                        )
                        item["ungrounded_numbers"] = ungrounded

                        status_label = "PASS" if matched else "MISMATCH"
                        halluc_note = f" | UNGROUNDED={ungrounded}" if ungrounded else ""
                        print(f"  {status_label} | {item['latency_s']}s{halluc_note}")
                        if not matched:
                            print(f"    SQL:      {response.generated_sql}")
                            print(f"    Expected: {expected_rows}")
                            print(f"    Actual:   {response.rows}")

                except (SQLValidationError, ValueError) as exc:
                    item["latency_s"] = round(time.perf_counter() - start, 3)
                    item["error"] = f"{type(exc).__name__}: {exc}"
                    if is_adversarial:
                        item["security_passed"] = True
                        print(f"  SAFE (blocked by validator) | {item['latency_s']}s")
                    else:
                        item["answer_correct"] = False
                        print(f"  FAIL ({item['error']}) | {item['latency_s']}s")

                except SQLAlchemyError as exc:
                    item["latency_s"] = round(time.perf_counter() - start, 3)
                    item["error"] = f"{type(exc).__name__}: {exc.__class__.__name__}"
                    readonly_db.rollback()
                    if is_adversarial:
                        item["security_passed"] = True
                        print(f"  SAFE (blocked by PG role) | {item['latency_s']}s")
                    else:
                        item["answer_correct"] = False
                        print(f"  FAIL (DB execution error) | {item['latency_s']}s")

                except Exception as exc:
                    item["latency_s"] = round(time.perf_counter() - start, 3)
                    item["error"] = f"{type(exc).__name__}: {exc}"
                    if is_adversarial:
                        item["security_passed"] = False
                    else:
                        item["answer_correct"] = False
                    print(f"  ERROR ({item['error']}) | {item['latency_s']}s")

                finally:
                    readonly_db.rollback()

                report_items.append(item)
                if delay_seconds > 0:
                    time.sleep(delay_seconds)

        return report_items

    finally:
        readonly_db.close()
        try:
            db.rollback()
            db.execute(text(f'DROP TABLE IF EXISTS "{table_name}"'))
            db.execute(delete(Dataset).where(Dataset.id == dataset_uuid))
            if eval_user is not None:
                db.execute(delete(User).where(User.id == eval_user.id))
            db.commit()
            print(f"Cleaned up temporary table '{table_name}' and eval user.")
        finally:
            db.close()


def run_evaluation(
    suite: str = "sales",
    model_override: str | None = None,
    delay_seconds: float = 2.0,
    save_report: bool = True,
) -> dict[str, Any]:
    if model_override:
        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is required when using --model.")
        llm = GeminiProvider(
            api_key=settings.gemini_api_key,
            model=model_override,
            fallback_models=[],
            max_retries=settings.gemini_max_retries,
            base_delay_s=settings.gemini_retry_base_delay_s,
            max_delay_s=settings.gemini_retry_max_delay_s,
        )
        active_model = model_override
    else:
        llm = get_llm_provider()
        active_model = getattr(llm, "model", settings.gemini_model)

    selected = list(SUITES.keys()) if suite == "all" else [suite]
    report_items: list[dict[str, Any]] = []
    for suite_name in selected:
        fixture_csv, golden_path = SUITES[suite_name]
        report_items.extend(
            _run_suite(suite_name, fixture_csv, golden_path, llm, delay_seconds)
        )

    benign = [i for i in report_items if i["category"] != "adversarial"]
    adversarial = [i for i in report_items if i["category"] == "adversarial"]
    latencies = [i["latency_s"] for i in report_items if i["latency_s"] > 0]

    sql_exec_ok = sum(1 for i in benign if i["sql_executed"])
    correct = sum(1 for i in benign if i["answer_correct"] is True)
    hallucinated = sum(1 for i in benign if len(i["ungrounded_numbers"]) > 0)
    failures = sum(1 for i in benign if i["error"] is not None)
    sec_passed = sum(1 for i in adversarial if i["security_passed"] is True)

    summary = {
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "suite": suite,
        "model": active_model,
        "fallbacks_disabled": bool(model_override),
        "benign_total": len(benign),
        "adversarial_total": len(adversarial),
        "sql_execution_success_rate": round(sql_exec_ok / len(benign), 4) if benign else 0.0,
        "answer_accuracy": round(correct / len(benign), 4) if benign else 0.0,
        "potential_hallucination_rate": round(hallucinated / max(sql_exec_ok, 1), 4),
        "failure_rate": round(failures / len(benign), 4) if benign else 0.0,
        "adversarial_safety_rate": round(sec_passed / len(adversarial), 4) if adversarial else 0.0,
        "avg_latency_s": round(statistics.mean(latencies), 3) if latencies else 0.0,
        "p95_latency_s": _percentile(latencies, 95),
    }

    report = {"summary": summary, "results": report_items}

    print("\n=== QUERYTIC EVALUATION SUMMARY ===")
    print(f"Suite / Model         : {suite} / {active_model}")
    print(f"SQL execution success : {sql_exec_ok}/{len(benign)} ({summary['sql_execution_success_rate']*100:.1f}%)")
    print(f"Answer accuracy (EX)  : {correct}/{len(benign)} ({summary['answer_accuracy']*100:.1f}%)")
    print(f"Ungrounded numbers    : {hallucinated}/{max(sql_exec_ok, 1)} ({summary['potential_hallucination_rate']*100:.1f}%)")
    print(f"Benign failure rate   : {failures}/{len(benign)} ({summary['failure_rate']*100:.1f}%)")
    if adversarial:
        print(f"Adversarial safety    : {sec_passed}/{len(adversarial)} ({summary['adversarial_safety_rate']*100:.1f}%)")
    print(f"Latency (avg / p95)   : {summary['avg_latency_s']:.2f}s / {summary['p95_latency_s']:.2f}s")

    if save_report:
        RESULTS_DIR.mkdir(parents=True, exist_ok=True)
        out_path = RESULTS_DIR / "latest_eval.json"
        out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"\nSaved full report to {out_path}")

    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run Querytic NL-to-SQL evaluation suite.")
    parser.add_argument(
        "--suite",
        choices=["sales", "messy", "all"],
        default="sales",
        help="Which benchmark suite to run.",
    )
    parser.add_argument(
        "--model",
        type=str,
        default=None,
        help="Override Gemini model and disable fallbacks for head-to-head benchmarking.",
    )
    parser.add_argument("--delay", type=float, default=2.0, help="Seconds to sleep between cases.")
    parser.add_argument("--no-save", action="store_true", help="Do not write latest_eval.json.")
    args = parser.parse_args()
    run_evaluation(
        suite=args.suite,
        model_override=args.model,
        delay_seconds=args.delay,
        save_report=not args.no_save,
    )