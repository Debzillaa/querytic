from types import SimpleNamespace

import pytest

from app.llm.gemini_provider import GeminiProvider


class FakeAPIError(Exception):
    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


class FakeModels:
    def __init__(self, outcomes: list[Exception | SimpleNamespace]) -> None:
        self.outcomes = list(outcomes)
        self.calls: list[str] = []

    def generate_content(self, *, model: str, contents: str, config: object) -> SimpleNamespace:
        self.calls.append(model)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def _make_provider(
    outcomes: list[Exception | SimpleNamespace],
    *,
    model: str = "gemini-3.5-flash-lite",
    fallback_models: list[str] | None = None,
    max_retries: int = 2,
    base_delay_s: float = 1.0,
    max_delay_s: float = 8.0,
) -> tuple[GeminiProvider, FakeModels, list[float]]:
    fake_models = FakeModels(outcomes)
    fake_client = SimpleNamespace(models=fake_models)
    sleeps: list[float] = []

    provider = GeminiProvider(
        api_key="test-key",
        model=model,
        fallback_models=fallback_models,
        max_retries=max_retries,
        base_delay_s=base_delay_s,
        max_delay_s=max_delay_s,
        jitter_ratio=0.0,
        sleep_fn=sleeps.append,
        client=fake_client,
    )
    return provider, fake_models, sleeps


def test_retries_transient_503_with_exponential_backoff():
    provider, models, sleeps = _make_provider(
        [
            FakeAPIError(503, "UNAVAILABLE"),
            FakeAPIError(429, "RESOURCE_EXHAUSTED"),
            SimpleNamespace(text='{"intent_summary":"ok","sql":"SELECT 1"}'),
        ],
        fallback_models=["gemini-3.6-flash"],
        max_retries=2,
        base_delay_s=1.0,
    )

    plan = provider.generate_sql("Count rows", "Columns: id", "ds_test")
    assert plan.sql == "SELECT 1"
    assert models.calls == [
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
    ]
    assert sleeps == [1.0, 2.0]


def test_routes_to_fallback_after_primary_exhausts_retries():
    provider, models, sleeps = _make_provider(
        [
            FakeAPIError(503, "UNAVAILABLE"),
            FakeAPIError(503, "UNAVAILABLE"),
            SimpleNamespace(text="There are 10 rows."),
        ],
        fallback_models=["gemini-3.6-flash"],
        max_retries=1,
        base_delay_s=1.0,
    )

    explanation = provider.explain_results("Count?", "Count rows", "SELECT 10", [{"n": 10}])
    assert explanation == "There are 10 rows."
    assert models.calls == [
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-3.6-flash",
    ]
    assert sleeps == [1.0]


def test_404_skips_same_model_retries_and_fails_over_immediately():
    provider, models, sleeps = _make_provider(
        [
            FakeAPIError(404, "NOT_FOUND"),
            SimpleNamespace(text='{"intent_summary":"ok","sql":"SELECT 2"}'),
        ],
        model="gemini-deprecated",
        fallback_models=["gemini-3.6-flash"],
        max_retries=2,
    )

    plan = provider.generate_sql("Count rows", "Columns: id", "ds_test")
    assert plan.sql == "SELECT 2"
    assert models.calls == ["gemini-deprecated", "gemini-3.6-flash"]
    assert sleeps == []


def test_non_retryable_401_fails_fast_without_fallback():
    provider, models, sleeps = _make_provider(
        [FakeAPIError(401, "API key invalid")],
        fallback_models=["gemini-3.6-flash"],
        max_retries=2,
    )

    with pytest.raises(FakeAPIError, match="API key invalid"):
        provider.generate_sql("Count rows", "Columns: id", "ds_test")

    assert models.calls == ["gemini-3.5-flash-lite"]
    assert sleeps == []


def test_deduplicates_model_candidates():
    provider, _, _ = _make_provider(
        [],
        model="gemini-3.5-flash-lite",
        fallback_models=["gemini-3.5-flash-lite", " gemini-3.6-flash ", "gemini-3.6-flash", ""],
    )

    assert provider.model_candidates == ["gemini-3.5-flash-lite", "gemini-3.6-flash"]


def test_raises_last_error_when_all_models_fail():
    last_err = FakeAPIError(503, "All pools congested")
    provider, models, sleeps = _make_provider(
        [
            FakeAPIError(503, "Primary down"),
            last_err,
        ],
        fallback_models=["gemini-3.6-flash"],
        max_retries=0,
    )

    with pytest.raises(FakeAPIError) as exc_info:
        provider.explain_results("Q", "I", "SELECT 1", [])

    assert exc_info.value is last_err
    assert models.calls == ["gemini-3.5-flash-lite", "gemini-3.6-flash"]
    assert sleeps == []


def test_caps_exponential_backoff_at_max_delay():
    provider, _, sleeps = _make_provider(
        [
            FakeAPIError(503, "t1"),
            FakeAPIError(503, "t2"),
            FakeAPIError(503, "t3"),
            SimpleNamespace(text="ok"),
        ],
        max_retries=3,
        base_delay_s=2.0,
        max_delay_s=5.0,
    )

    assert provider.explain_results("Q", "I", "SELECT 1", []) == "ok"
    assert sleeps == [2.0, 4.0, 5.0]