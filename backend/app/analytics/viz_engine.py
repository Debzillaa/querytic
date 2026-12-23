from datetime import date, datetime
from decimal import Decimal
import re
from typing import Any

from app.schemas.nl_query import ChartSpec

TEMPORAL_NAME_HINTS = (
    "date",
    "year",
    "month",
    "quarter",
    "week",
    "day",
    "time",
    "period",
)
ISO_DATE_PATTERN = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")


def _humanize(col_name: str) -> str:
    """Convert snake_case column names to readable axis labels."""
    return col_name.replace("_", " ").title()


def _is_numeric_series(values: list[Any]) -> bool:
    non_null = [v for v in values if v is not None]
    if not non_null:
        return False
    return all(
        isinstance(v, (int, float, Decimal)) and not isinstance(v, bool)
        for v in non_null
    )


def _is_temporal_series(col_name: str, values: list[Any]) -> bool:
    non_null = [v for v in values if v is not None]
    if not non_null:
        return False

    if all(isinstance(v, (date, datetime)) for v in non_null):
        return True

    lower_name = col_name.lower()
    has_time_hint = any(hint in lower_name for hint in TEMPORAL_NAME_HINTS)

    # Catch integer years like 2020, 2021, 2022 when column name indicates time
    if has_time_hint and _is_numeric_series(non_null):
        return all(1900 <= float(v) <= 2100 for v in non_null)

    # Catch ISO date/month strings like "2022-06" or "2022-06-12"
    if all(isinstance(v, str) and ISO_DATE_PATTERN.match(v.strip()) for v in non_null):
        return True

    return False


def recommend_chart(
    columns: list[str],
    rows: list[dict[str, Any]],
    title: str,
) -> ChartSpec | None:
    """
    Determine whether query results warrant a visualization and return a ChartSpec,
    or None if a chart would not add value (e.g., single scalar or wide raw table).
    """
    if len(rows) < 2 or not columns or len(columns) > 4:
        return None

    temporal_cols: list[str] = []
    numeric_cols: list[str] = []
    categorical_cols: list[str] = []

    for col in columns:
        values = [row.get(col) for row in rows]
        if _is_temporal_series(col, values):
            temporal_cols.append(col)
        elif _is_numeric_series(values):
            numeric_cols.append(col)
        else:
            categorical_cols.append(col)

    # 1. Time-series trend -> Line chart
    if temporal_cols and numeric_cols:
        x_col = temporal_cols[0]
        y_col = numeric_cols[0]
        return ChartSpec(
            chart_type="line",
            title=title,
            x_axis=x_col,
            y_axis=y_col,
            x_label=_humanize(x_col),
            y_label=_humanize(y_col),
            reason=f"Time-based progression of '{y_col}' over '{x_col}'.",
        )

    # 2. Category comparison -> Bar chart (avoid unreadable 100-bar charts)
    if categorical_cols and numeric_cols and len(rows) <= 25:
        x_col = categorical_cols[0]
        y_col = numeric_cols[0]
        return ChartSpec(
            chart_type="bar",
            title=title,
            x_axis=x_col,
            y_axis=y_col,
            x_label=_humanize(x_col),
            y_label=_humanize(y_col),
            reason=f"Categorical comparison of '{y_col}' across '{x_col}'.",
        )

    # 3. Two numeric variables -> Scatter plot
    if len(numeric_cols) >= 2 and not categorical_cols:
        x_col, y_col = numeric_cols[0], numeric_cols[1]
        return ChartSpec(
            chart_type="scatter",
            title=title,
            x_axis=x_col,
            y_axis=y_col,
            x_label=_humanize(x_col),
            y_label=_humanize(y_col),
            reason=f"Relationship between numeric variables '{x_col}' and '{y_col}'.",
        )

    # 4. Single numeric distribution -> Histogram
    if len(columns) == 1 and len(numeric_cols) == 1 and len(rows) >= 5:
        x_col = numeric_cols[0]
        return ChartSpec(
            chart_type="histogram",
            title=title,
            x_axis=x_col,
            y_axis=None,
            x_label=_humanize(x_col),
            y_label="Frequency",
            reason=f"Distribution of values in '{x_col}'.",
        )

    return None