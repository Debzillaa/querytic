from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.analytics import router as analytics_router
from app.api.auth import get_current_user
from app.core.database import get_db, get_readonly_db
from app.core.rate_limit import llm_rate_limiter
from app.llm.base import LLMProvider
from app.schemas.nl_query import AnalyticalPlan, SQLGenerationPlan


class FakeLLM(LLMProvider):
    """Deterministic fake LLM for testing pipeline wiring and security layers."""

    def __init__(self, sql_to_return: str) -> None:
        self.sql_to_return = sql_to_return

    def generate_plan(
        self,
        question: str,
        schema_context: str,
        conversation_context: str = "",
    ) -> AnalyticalPlan:
        raise NotImplementedError

    def generate_sql(
        self,
        question: str,
        schema_context: str,
        table_name: str,
        conversation_context: str = "",
    ) -> SQLGenerationPlan:
        return SQLGenerationPlan(
            intent_summary="Simulated query",
            sql=self.sql_to_return,
        )

    def explain_results(
        self,
        question: str,
        intent_summary: str,
        generated_sql: str,
        rows: list[dict[str, Any]],
    ) -> str:
        return f"Returned {len(rows)} row(s)."


class FakeDB:
    def __init__(self, dataset: SimpleNamespace) -> None:
        self.dataset = dataset

    def get(self, model: Any, obj_id: Any) -> SimpleNamespace | None:
        return self.dataset if obj_id == self.dataset.id else None

    def rollback(self) -> None:
        pass


class FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def keys(self) -> list[str]:
        return list(self._rows[0].keys()) if self._rows else []

    def fetchall(self) -> list[SimpleNamespace]:
        return [SimpleNamespace(_mapping=r) for r in self._rows]


class FakeReadOnlyDB:
    def __init__(self, rows: list[dict[str, Any]] | None = None) -> None:
        self.execute_calls = 0
        self._rows = rows or []

    def execute(self, statement: Any) -> FakeResult:
        self.execute_calls += 1
        return FakeResult(self._rows)


@pytest.fixture
def isolated_app():
    llm_rate_limiter.reset()
    # Mount only analytics_router so startup lifespan does not connect to PostgreSQL
    app = FastAPI()
    app.include_router(analytics_router)
    yield app
    app.dependency_overrides.clear()
    llm_rate_limiter.reset()


@pytest.mark.parametrize(
    "injected_sql",
    [
        "SELECT * FROM datasets",
        "SELECT * FROM conversation_messages",
        "DROP TABLE datasets",
        "SELECT pg_sleep(10) FROM ds_testtable",
    ],
)
def test_ask_sql_blocks_compromised_llm_before_db_execution(
    isolated_app,
    monkeypatch,
    injected_sql,
):
    dataset_id = uuid4()
    owner = SimpleNamespace(
        id=uuid4(),
        email="owner@querytic.dev",
        is_active=True,
    )
    dataset = SimpleNamespace(
        id=dataset_id,
        owner_id=owner.id,
        table_name="ds_testtable",
        original_filename="sales.csv",
        row_count=10,
    )
    fake_ro_db = FakeReadOnlyDB()

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)
    isolated_app.dependency_overrides[get_readonly_db] = lambda: fake_ro_db
    monkeypatch.setattr(
        "app.services.nl_analytics_service._build_schema_context",
        lambda db, ds: "Columns:\n- country (TEXT)",
    )
    monkeypatch.setattr(
        "app.api.analytics.get_llm_provider",
        lambda: FakeLLM(sql_to_return=injected_sql),
    )

    client = TestClient(isolated_app)
    response = client.post(
        f"/api/datasets/{dataset_id}/ask-sql",
        json={"question": "Show me data"},
    )

    assert response.status_code == 400
    assert fake_ro_db.execute_calls == 0


def test_ask_sql_happy_path_returns_chart_and_conversation_id(
    isolated_app,
    monkeypatch,
):
    dataset_id = uuid4()
    conv_id = uuid4()
    owner = SimpleNamespace(
        id=uuid4(),
        email="owner@querytic.dev",
        is_active=True,
    )
    dataset = SimpleNamespace(
        id=dataset_id,
        owner_id=owner.id,
        table_name="ds_testtable",
        original_filename="sales.csv",
        row_count=25,
    )
    fake_ro_db = FakeReadOnlyDB(
        rows=[
            {"year": 2022, "total": 10},
            {"year": 2023, "total": 15},
        ]
    )

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)
    isolated_app.dependency_overrides[get_readonly_db] = lambda: fake_ro_db
    monkeypatch.setattr(
        "app.services.nl_analytics_service._build_schema_context",
        lambda db, ds: "Columns:\n- year (INTEGER)\n- total (INTEGER)",
    )
    monkeypatch.setattr(
        "app.api.analytics.get_llm_provider",
        lambda: FakeLLM(sql_to_return="SELECT year, total FROM ds_testtable"),
    )
    monkeypatch.setattr(
        "app.api.analytics.save_conversation_turn",
        lambda **kwargs: SimpleNamespace(id=conv_id),
    )

    client = TestClient(isolated_app)
    response = client.post(
        f"/api/datasets/{dataset_id}/ask-sql",
        json={"question": "Show yearly totals"},
    )

    assert response.status_code == 200
    body = response.json()
    assert fake_ro_db.execute_calls == 1
    assert "LIMIT 500" in body["generated_sql"]
    assert body["chart"]["chart_type"] == "line"
    assert body["conversation_id"] == str(conv_id)
    assert body["explanation"] == "Returned 2 row(s)."