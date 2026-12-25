import os

import pytest
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from app.core.database import ReadOnlySessionLocal

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_PG_SECURITY_TESTS") != "1",
    reason="Set RUN_PG_SECURITY_TESTS=1 to run live PostgreSQL role-isolation checks.",
)


@pytest.mark.parametrize(
    "metadata_table",
    ["users", "datasets", "conversations", "conversation_messages"],
)
def test_readonly_role_cannot_read_metadata_tables(metadata_table):
    with ReadOnlySessionLocal() as db:
        with pytest.raises(ProgrammingError):
            db.execute(text(f'SELECT * FROM "{metadata_table}" LIMIT 1'))


def test_readonly_role_cannot_create_tables():
    with ReadOnlySessionLocal() as db:
        with pytest.raises(ProgrammingError):
            db.execute(text("CREATE TABLE rogue_table (id INT)"))