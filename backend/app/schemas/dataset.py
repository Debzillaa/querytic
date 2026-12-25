from typing import Any

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class DatasetUploadResponse(BaseModel):
    dataset_id: str
    original_filename: str
    table_name: str
    size_bytes: int
    row_count: int
    column_count: int
    columns: list[str]
    status: str


class DatasetSummary(BaseModel):
    id: UUID
    original_filename: str
    table_name: str
    size_bytes: int
    row_count: int
    column_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


class NumericStats(BaseModel):
    min: float | None = None
    max: float | None = None
    mean: float | None = None
    median: float | None = None
    std: float | None = None
    q25: float | None = None
    q75: float | None = None


class CategoryValue(BaseModel):
    value: str
    count: int


class ColumnProfile(BaseModel):
    name: str
    dtype: str
    inferred_type: str  # "numeric", "categorical", "boolean", "datetime"
    missing_count: int
    missing_percentage: float
    unique_count: int
    numeric_stats: NumericStats | None = None
    top_values: list[CategoryValue] | None = None


class DatasetProfileResponse(BaseModel):
    dataset_id: str
    row_count: int
    column_count: int
    missing_values_total: int
    missing_percentage: float
    duplicate_rows: int
    memory_usage_bytes: int
    columns: list[ColumnProfile]

class DatasetRowsResponse(BaseModel):
    dataset_id: str
    total_rows: int
    limit: int
    offset: int
    has_more: bool
    columns: list[str]
    rows: list[dict[str, Any]]