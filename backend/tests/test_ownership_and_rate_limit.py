from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.analytics import router as analytics_router
from app.api.auth import get_current_user
from app.core.database import get_db, get_readonly_db
from app.core.rate_limit import SlidingWindowRateLimiter, llm_rate_limiter


class FakeDB:
    def __init__(self, dataset: SimpleNamespace) -> None:
        self.dataset = dataset

    def get(self, model: Any, obj_id: Any) -> SimpleNamespace | None:
        return self.dataset if obj_id == self.dataset.id else None

    def rollback(self) -> None:
        pass


class TrackingReadOnlyDB:
    def __init__(self) -> None:
        self.execute_calls = 0

    def execute(self, statement: Any) -> Any:
        self.execute_calls += 1
        raise AssertionError("Read-only DB must not be queried on unauthorized access.")


@pytest.fixture
def isolated_app():
    llm_rate_limiter.reset()
    app = FastAPI()
    app.include_router(analytics_router)
    yield app
    app.dependency_overrides.clear()
    llm_rate_limiter.reset()


def test_unauthenticated_request_returns_401(isolated_app):
    client = TestClient(isolated_app)
    response = client.post(
        f"/api/datasets/{uuid4()}/ask-sql",
        json={"question": "How many rows?"},
    )
    assert response.status_code == 401


def test_cross_user_dataset_access_returns_404(isolated_app):
    owner_id = uuid4()
    intruder = SimpleNamespace(
        id=uuid4(),
        email="intruder@querytic.dev",
        is_active=True,
    )
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner_id,
        table_name="ds_private",
        original_filename="private.csv",
        row_count=5,
    )
    fake_ro_db = TrackingReadOnlyDB()

    isolated_app.dependency_overrides[get_current_user] = lambda: intruder
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)
    isolated_app.dependency_overrides[get_readonly_db] = lambda: fake_ro_db

    client = TestClient(isolated_app)
    response = client.post(
        f"/api/datasets/{dataset.id}/ask-sql",
        json={"question": "Show me everything"},
    )

    assert response.status_code == 404
    assert fake_ro_db.execute_calls == 0


def test_sliding_window_rate_limiter_blocks_and_isolates_keys():
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
    limiter.check("user:a")
    limiter.check("user:a")

    with pytest.raises(Exception) as exc_info:
        limiter.check("user:a")
    assert exc_info.value.status_code == 429
    assert int(exc_info.value.headers["Retry-After"]) >= 1

    # Different user key stays unaffected
    limiter.check("user:b")


def test_ask_sql_endpoint_enforces_rate_limit(isolated_app, monkeypatch):
    monkeypatch.setattr(llm_rate_limiter, "max_requests", 2)
    owner = SimpleNamespace(id=uuid4(), email="owner@querytic.dev", is_active=True)
    dataset = SimpleNamespace(
        id=uuid4(),
        owner_id=owner.id,
        table_name="ds_owned",
        original_filename="sales.csv",
        row_count=5,
    )
    isolated_app.dependency_overrides[get_current_user] = lambda: owner
    isolated_app.dependency_overrides[get_db] = lambda: FakeDB(dataset)
    isolated_app.dependency_overrides[get_readonly_db] = lambda: TrackingReadOnlyDB()

    client = TestClient(isolated_app)
    # Use a missing dataset id to trip rate limiter after 2 requests without hitting Gemini
    other_id = uuid4()
    assert client.post(f"/api/datasets/{other_id}/ask-sql", json={"question": "Hi there"}).status_code == 404
    assert client.post(f"/api/datasets/{other_id}/ask-sql", json={"question": "Hi again"}).status_code == 404

    throttled = client.post(f"/api/datasets/{other_id}/ask-sql", json={"question": "Third call"})
    assert throttled.status_code == 429
    assert "Retry-After" in throttled.headers