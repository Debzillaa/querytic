from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pandas as pd
import pytest

from app.api.analytics import router as analytics_router
from app.api.auth import get_current_user
from app.api.datasets import router as datasets_router
from app.core.database import get_db


class FakeDB:
    def __init__(self, dataset: SimpleNamespace | None = None) -> None:
        self.dataset = dataset
        self.executed: list[str] = []
        self.deleted: list[Any] = []
        self.committed = False
        self.rolled_back = False

    def get(self, model: Any, obj_id: Any) -> SimpleNamespace | None:
        if self.dataset is not None and obj_id == self.dataset.id:
            return self.dataset
        return None

    def execute(self, statement: Any) -> None:
        self.executed.append(str(statement))

    def delete(self, obj: Any) -> None:
        self.deleted.append(obj)

    def commit(self) -> None:
        self.committed = True

    def rollback(self) -> None:
        self.rolled_back = True


@pytest.fixture
def isolated_app():
    app = FastAPI()
    app.include_router(datasets_router)
    app.include_router(analytics_router)
    yield app
    app.dependency_overrides.clear()


def test_profile_reads_from_postgres_instead_of_disk(isolated_app, monkeypatch):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner.id,
        table_name="ds_abc123",
    )
    loaded_tables: list[str] = []

    def fake_loader(db: Any, table_name: str) -> pd.DataFrame:
        loaded_tables.append(table_name)
        return pd.DataFrame({"price": [10.0, 20.0], "city": ["A", "B"]})

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)
    monkeypatch.setattr("app.api.datasets.load_table_as_dataframe", fake_loader)

    client = TestClient(isolated_app)
    res = client.get(f"/api/datasets/{dataset.id}/profile")

    assert res.status_code == 200
    assert loaded_tables == ["ds_abc123"]
    body = res.json()
    assert body["row_count"] == 2
    assert body["column_count"] == 2


def test_delete_dataset_drops_table_and_returns_204(isolated_app):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner.id,
        table_name="ds_abc123",
    )
    fake_db = FakeDB(dataset)

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: fake_db

    client = TestClient(isolated_app)
    res = client.delete(f"/api/datasets/{dataset.id}")

    assert res.status_code == 204
    assert fake_db.executed == ['DROP TABLE IF EXISTS "ds_abc123"']
    assert fake_db.deleted == [dataset]
    assert fake_db.committed is True


def test_delete_dataset_cross_user_returns_404_without_drop(isolated_app):
    intruder = SimpleNamespace(id=uuid4(), email="intruder@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=uuid4(),
        table_name="ds_private",
    )
    fake_db = FakeDB(dataset)

    isolated_app.dependency_overrides[get_current_user] = lambda: intruder
    isolated_app.dependency_overrides[get_db] = lambda: fake_db

    client = TestClient(isolated_app)
    res = client.delete(f"/api/datasets/{dataset.id}")

    assert res.status_code == 404
    assert fake_db.executed == []
    assert fake_db.deleted == []
    assert fake_db.committed is False


def test_delete_dataset_rejects_unsafe_table_identifier(isolated_app):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner.id,
        table_name='users"; DROP TABLE datasets; --',
    )
    fake_db = FakeDB(dataset)

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: fake_db

    client = TestClient(isolated_app)
    res = client.delete(f"/api/datasets/{dataset.id}")

    assert res.status_code == 500
    assert fake_db.executed == []
    assert fake_db.deleted == []
    assert fake_db.committed is False


def test_delete_conversation_returns_204_for_owner(isolated_app, monkeypatch):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(id=uuid4(), owner_id=owner.id, table_name="ds_owned")
    conv_id = uuid4()
    deleted_pairs: list[tuple[Any, Any]] = []

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)
    monkeypatch.setattr(
        "app.api.analytics.delete_conversation",
        lambda db, ds_id, c_id: deleted_pairs.append((ds_id, c_id)),
    )

    client = TestClient(isolated_app)
    res = client.delete(f"/api/datasets/{dataset.id}/conversations/{conv_id}")

    assert res.status_code == 204
    assert deleted_pairs == [(dataset.id, conv_id)]


def test_delete_conversation_returns_404_for_missing_or_cross_user(
    isolated_app, monkeypatch
):
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(id=uuid4(), owner_id=owner.id, table_name="ds_owned")

    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)

    def raise_missing(db: Any, ds_id: Any, c_id: Any) -> None:
        raise LookupError("Conversation not found.")

    monkeypatch.setattr("app.api.analytics.delete_conversation", raise_missing)

    client = TestClient(isolated_app)
    res = client.delete(f"/api/datasets/{dataset.id}/conversations/{uuid4()}")
    assert res.status_code == 404

    # Cross-user check
    intruder = SimpleNamespace(id=uuid4(), email="intruder@querytic.dev", is_active=True)
    isolated_app.dependency_overrides[get_current_user] = lambda: intruder
    res_idor = client.delete(f"/api/datasets/{dataset.id}/conversations/{uuid4()}")
    assert res_idor.status_code == 404