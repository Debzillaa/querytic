from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.analytics import AnalyticsQueryRequest

ChartType = Literal["bar", "line", "scatter", "histogram"]


class ChartSpec(BaseModel):
    chart_type: ChartType
    title: str
    x_axis: str
    y_axis: str | None = None
    x_label: str
    y_label: str | None = None
    reason: str


class NLQueryRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=500)
    conversation_id: UUID | None = None


class AnalyticalPlan(BaseModel):
    intent_summary: str = Field(
        ...,
        description="One-sentence summary of what the query computes to answer the question.",
    )
    query: AnalyticsQueryRequest


class SQLGenerationPlan(BaseModel):
    intent_summary: str = Field(
        ...,
        description="One-sentence summary of what the SQL query computes.",
    )
    sql: str = Field(
        ...,
        description="A single read-only PostgreSQL SELECT query against the target table.",
    )


class NLQueryResponse(BaseModel):
    dataset_id: str
    conversation_id: UUID | None = None
    question: str
    intent_summary: str
    generated_sql: str
    row_count: int
    columns: list[str]
    rows: list[dict[str, Any]]
    explanation: str
    chart: ChartSpec | None = None


class ConversationMessageOut(BaseModel):
    id: UUID
    turn_number: int
    mode: str
    question: str
    intent_summary: str
    generated_sql: str
    explanation: str
    result_preview: list[dict[str, Any]]
    chart_spec: dict[str, Any] | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationSummary(BaseModel):
    id: UUID
    dataset_id: UUID
    title: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationDetail(ConversationSummary):
    messages: list[ConversationMessageOut]