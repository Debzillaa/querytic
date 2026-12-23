import pandas as pd
import pytest

from app.services.dataset_service import load_csv, sanitize_column_names
from app.services.profiling_service import generate_dataset_profile


def test_sanitize_column_names_normalizes_and_deduplicates():
    raw = ["Total Revenue ($)", "1st Quarter", "City", "city", "   "]
    assert sanitize_column_names(raw) == [
        "total_revenue",
        "col_1st_quarter",
        "city",
        "city_1",
        "col",
    ]


def test_sanitize_column_names_truncates_long_headers():
    long_name = "a" * 80
    result = sanitize_column_names([long_name])
    assert len(result[0]) == 55


def test_load_csv_valid(tmp_path):
    csv_file = tmp_path / "sales.csv"
    csv_file.write_text("product,price\nApple,1.5\nBanana,0.75\n", encoding="utf-8")

    df = load_csv(csv_file)
    assert len(df) == 2
    assert list(df.columns) == ["product", "price"]


def test_load_csv_rejects_empty_file(tmp_path):
    csv_file = tmp_path / "empty.csv"
    csv_file.write_text("", encoding="utf-8")

    with pytest.raises(ValueError, match="no parseable data"):
        load_csv(csv_file)


def test_load_csv_rejects_headers_only(tmp_path):
    csv_file = tmp_path / "headers_only.csv"
    csv_file.write_text("product,price\n", encoding="utf-8")

    with pytest.raises(ValueError, match="no data rows"):
        load_csv(csv_file)


def test_load_csv_rejects_invalid_utf8(tmp_path):
    bad_file = tmp_path / "fake.csv"
    bad_file.write_bytes(b"\xff\xfe\x00\x01")

    with pytest.raises(ValueError, match="UTF-8"):
        load_csv(bad_file)


def test_generate_dataset_profile_stats_and_types():
    df = pd.DataFrame(
        {
            "price": [10.0, 20.0, None, 10.0],
            "city": ["A", "B", "A", "A"],
            "active": [True, False, True, True],
        }
    )

    profile = generate_dataset_profile(df, dataset_id="test-id")
    assert profile.row_count == 4
    assert profile.column_count == 3
    assert profile.missing_values_total == 1
    assert profile.missing_percentage == 8.33
    assert profile.duplicate_rows == 1

    by_name = {col.name: col for col in profile.columns}
    assert by_name["price"].inferred_type == "numeric"
    assert by_name["price"].numeric_stats is not None
    assert by_name["price"].numeric_stats.min == 10.0
    assert by_name["price"].numeric_stats.max == 20.0
    assert by_name["price"].numeric_stats.mean == 13.3333

    assert by_name["city"].inferred_type == "categorical"
    assert by_name["city"].top_values[0].value == "A"
    assert by_name["city"].top_values[0].count == 3

    assert by_name["active"].inferred_type == "boolean"
    assert by_name["active"].numeric_stats is None