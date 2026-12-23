import pytest

from app.analytics.sql_validator import SQLValidationError, validate_and_prepare_sql

ALLOWED_TABLE = "ds_5aeb419f41cb4487a51c90e0396daf29"


def test_allows_select_and_adds_default_limit():
    sql = validate_and_prepare_sql(
        f"SELECT country, COUNT(*) AS n FROM {ALLOWED_TABLE} GROUP BY country",
        ALLOWED_TABLE,
    )
    assert "LIMIT 500" in sql


def test_preserves_explicit_limit():
    sql = validate_and_prepare_sql(
        f"SELECT country FROM {ALLOWED_TABLE} LIMIT 10",
        ALLOWED_TABLE,
    )
    assert "LIMIT 10" in sql
    assert "LIMIT 500" not in sql


def test_allows_cte_referencing_only_allowed_table():
    raw = (
        f"WITH counts AS (SELECT country, COUNT(*) AS n FROM {ALLOWED_TABLE} GROUP BY country) "
        "SELECT * FROM counts ORDER BY n DESC"
    )
    sql = validate_and_prepare_sql(raw, ALLOWED_TABLE)
    assert "WITH counts AS" in sql
    assert "LIMIT 500" in sql


def test_allows_drop_word_inside_string_literal():
    # Proves AST parsing avoids false positives from naive keyword regexes
    sql = validate_and_prepare_sql(
        f"SELECT city FROM {ALLOWED_TABLE} WHERE city = 'Dropmore'",
        ALLOWED_TABLE,
    )
    assert "'Dropmore'" in sql


@pytest.mark.parametrize(
    "malicious_sql",
    [
        "",
        "   ;  ",
        f"SELECT * FROM {ALLOWED_TABLE}; DROP TABLE datasets;",
        "SELECT * FROM datasets",
        "SELECT * FROM conversation_messages",
        "SELECT * FROM pg_catalog.pg_tables",
        "SELECT * FROM information_schema.tables",
        f"DELETE FROM {ALLOWED_TABLE}",
        f"UPDATE {ALLOWED_TABLE} SET country = 'X'",
        f"INSERT INTO {ALLOWED_TABLE} (country) VALUES ('X')",
        f"DROP TABLE {ALLOWED_TABLE}",
        f"WITH d AS (DELETE FROM {ALLOWED_TABLE} RETURNING *) SELECT * FROM d",
        f"SELECT pg_sleep(10) FROM {ALLOWED_TABLE}",
        f"SELECT dblink('host=evil', 'SELECT 1') FROM {ALLOWED_TABLE}",
        "SELECT FROM WHERE (((",
    ],
)
def test_blocks_unsafe_or_invalid_sql(malicious_sql):
    with pytest.raises(SQLValidationError):
        validate_and_prepare_sql(malicious_sql, ALLOWED_TABLE)