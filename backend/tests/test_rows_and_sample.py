from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.auth import get_current_user
from app.api.datasets import router as datasets_router
from app.core.database import get_db


class FakeResult:
    def __init__(self, columns: list[str], rows: list[dict[str, Any]]) -> None:
        self._columns = columns
        self._rows = rows

    def keys(self) -> list[str]:
        return self._columns

    def fetchall(self) -> list[SimpleNamespace]:
        return [SimpleNamespace(_mapping=r) for r in self._rows]


class FakeDB:
    def __init__(
        self,
        dataset: SimpleNamespace | None = None,
        result: FakeResult | None = None,
    ) -> None:
        self.dataset = dataset
        self.result = result or FakeResult(["id", "name"], [])
        self.calls: list[tuple[str, dict[str, Any] | None]] = []
        self.added: list[Any] = []
        self.committed = False

    def get(self, model: Any, obj_id: Any) -> SimpleNamespace | None:
        if self.dataset is not None and obj_id == self.dataset.id:
            return self.dataset
        return None

    def execute(
        self, statement: Any, params: dict[str, Any] | None = None
    ) -> FakeResult:
        self.calls.append((str(statement), params))
        return self.result

    def add(self, obj: Any) -> None:
        self.added.append(obj)

    def commit(self) -> None:
        self.committed = True

    def rollback(self) -> None:
        pass


@pytest.fixture
def isolated_app():
    app = FastAPI()
    app.include_router(datasets_router)
    yield app
    app.dependency_overrides.clear()


def test_get_rows_returns_paginated_slice_and_has_more(isolated_app):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner.id,
        table_name="ds_sales123",
        row_count=5,
    )
    fake_db = FakeDB(
        dataset=dataset,
        result=FakeResult(
            columns=["order_id", "revenue"],
            rows=[
                {"order_id": 1001, "revenue": 2400.0},
                {"order_id": 1002, "revenue": 125.0},
            ],
        ),
    )

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: fake_db

    client = TestClient(isolated_app)
    res = client.get(f"/api/datasets/{dataset.id}/rows?limit=2&offset=0")

    assert res.status_code == 200
    body = res.json()
    assert body["total_rows"] == 5
    assert body["limit"] == 2
    assert body["offset"] == 0
    assert body["has_more"] is True
    assert body["columns"] == ["order_id", "revenue"]
    assert len(body["rows"]) == 2
    assert fake_db.calls[0][1] == {"limit": 2, "offset": 0}


def test_get_rows_cross_user_returns_404_and_validates_bounds(isolated_app):
    intruder = SimpleNamespace(id=uuid4(), email="intruder@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=uuid4(),
        table_name="ds_private",
        row_count=10,
    )
    fake_db = FakeDB(dataset=dataset)

    isolated_app.dependency_overrides[get_current_user] = lambda: intruder
    isolated_app.dependency_overrides[get_db] = lambda: fake_db

    client = TestClient(isolated_app)
    assert client.get(f"/api/datasets/{dataset.id}/rows").status_code == 404
    assert fake_db.calls == []

    # Invalid pagination bounds
    assert client.get(f"/api/datasets/{dataset.id}/rows?limit=500").status_code == 422
    assert client.get(f"/api/datasets/{dataset.id}/rows?offset=-1").status_code == 422


def test_get_rows_rejects_unsafe_table_identifier(isolated_app):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner.id,
        table_name='ds_bad"; DROP TABLE users; --',
        row_count=10,
    )
    fake_db = FakeDB(dataset=dataset)

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: fake_db

    client = TestClient(isolated_app)
    res = client.get(f"/api/datasets/{dataset.id}/rows")

    assert res.status_code == 500
    assert fake_db.calls == []


def test_load_sample_dataset_requires_auth(isolated_app):
    client = TestClient(isolated_app)
    res = client.post("/api/datasets/sample")
    assert res.status_code == 401


def test_load_sample_dataset_persists_owned_table(isolated_app, monkeypatch):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    fake_db = FakeDB()
    saved_tables: list[str] = []

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: fake_db
    monkeypatch.setattr(
        "app.api.datasets.save_dataframe_to_postgres",
        lambda df, table_name, db: saved_tables.append(table_name),
    )

    client = TestClient(isolated_app)
    res = client.post("/api/datasets/sample")

    assert res.status_code == 201
    body = res.json()
    assert body["original_filename"] == "sample_sales.csv"
    assert body["row_count"] == 16
    assert body["column_count"] == 9
    assert len(saved_tables) == 1
    assert saved_tables[0] == body["table_name"]
    assert fake_db.committed is True
    assert fake_db.added[0].owner_id == owner.id


def test_load_sample_dataset_returns_404_when_fixture_missing(
    isolated_app, monkeypatch, tmp_path
):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB()
    monkeypatch.setattr("app.api.datasets.SAMPLE_CSV_PATH", tmp_path / "missing.csv")

    client = TestClient(isolated_app)
    assert client.post("/api/datasets/sample").status_code == 404