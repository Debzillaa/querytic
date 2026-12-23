from decimal import Decimal

from app.analytics.viz_engine import recommend_chart


def test_recommends_line_for_iso_dates_and_decimal_metric():
    spec = recommend_chart(
        columns=["month", "revenue"],
        rows=[
            {"month": "2024-01", "revenue": Decimal("100.50")},
            {"month": "2024-02", "revenue": Decimal("145.75")},
        ],
        title="Monthly Revenue",
    )
    assert spec is not None
    assert spec.chart_type == "line"
    assert spec.x_axis == "month"
    assert spec.y_axis == "revenue"


def test_recommends_line_for_integer_years():
    spec = recommend_chart(
        columns=["subscription_year", "count"],
        rows=[
            {"subscription_year": 2021, "count": 12},
            {"subscription_year": 2022, "count": 18},
        ],
        title="Subscriptions by Year",
    )
    assert spec is not None
    assert spec.chart_type == "line"


def test_recommends_bar_for_categorical_and_numeric():
    spec = recommend_chart(
        columns=["country", "customer_count"],
        rows=[
            {"country": "Finland", "customer_count": 20},
            {"country": "Peru", "customer_count": 15},
        ],
        title="Top Countries",
    )
    assert spec is not None
    assert spec.chart_type == "bar"


def test_recommends_scatter_for_two_numeric_columns():
    spec = recommend_chart(
        columns=["price", "units_sold"],
        rows=[
            {"price": 10.0, "units_sold": 50},
            {"price": 20.0, "units_sold": 25},
        ],
        title="Price vs Units Sold",
    )
    assert spec is not None
    assert spec.chart_type == "scatter"


def test_recommends_histogram_for_single_numeric_series():
    spec = recommend_chart(
        columns=["age"],
        rows=[{"age": n} for n in (20, 22, 25, 30, 35)],
        title="Age Distribution",
    )
    assert spec is not None
    assert spec.chart_type == "histogram"
    assert spec.y_axis is None


def test_returns_none_for_single_scalar():
    spec = recommend_chart(
        columns=["pct_org"],
        rows=[{"pct_org": Decimal("18.5")}],
        title="Org Email Share",
    )
    assert spec is None


def test_returns_none_for_wide_table_or_too_many_categories():
    wide_rows = [
        {"a": 1, "b": 2, "c": 3, "d": 4, "e": 5},
        {"a": 2, "b": 3, "c": 4, "d": 5, "e": 6},
    ]
    assert recommend_chart(["a", "b", "c", "d", "e"], wide_rows, "Wide") is None

    too_many_bars = [{"cat": f"C{i}", "val": i} for i in range(26)]
    assert recommend_chart(["cat", "val"], too_many_bars, "Too Many") is None


def test_does_not_treat_boolean_as_numeric():
    spec = recommend_chart(
        columns=["is_active", "count"],
        rows=[
            {"is_active": True, "count": 40},
            {"is_active": False, "count": 10},
        ],
        title="Active Split",
    )
    assert spec is not None
    assert spec.chart_type == "bar"