import json
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.conversation import Conversation, ConversationMessage
from app.schemas.nl_query import NLQueryResponse

MAX_HISTORY_TURNS = 5
MAX_PREVIEW_ROWS = 3
MAX_ROW_PREVIEW_CHARS = 450


def _to_json_safe(value: Any) -> Any:
    """Convert Decimal, date, datetime, etc. into standard JSON-serializable values."""
    return json.loads(json.dumps(value, default=str, allow_nan=False))


def get_existing_conversation(
    db: Session,
    dataset_id: UUID,
    conversation_id: UUID,
) -> Conversation:
    """Fetch a conversation strictly scoped to dataset_id to prevent cross-dataset leakage."""
    stmt = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.dataset_id == dataset_id,
    )
    conversation = db.scalar(stmt)
    if not conversation:
        raise LookupError(
            f"Conversation '{conversation_id}' not found for dataset '{dataset_id}'."
        )
    return conversation


def build_conversation_context(
    db: Session,
    conversation_id: UUID,
    max_turns: int = MAX_HISTORY_TURNS,
) -> str:
    """Format the most recent turns (oldest to newest) as compact LLM context."""
    stmt = (
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == conversation_id)
        .order_by(ConversationMessage.turn_number.desc())
        .limit(max_turns)
    )
    recent_turns = list(reversed(db.scalars(stmt).all()))
    if not recent_turns:
        return ""

    blocks: list[str] = []
    for turn in recent_turns:
        preview_json = json.dumps(turn.result_preview, default=str)
        if len(preview_json) > MAX_ROW_PREVIEW_CHARS:
            preview_json = preview_json[:MAX_ROW_PREVIEW_CHARS] + "...(truncated)"

        blocks.append(
            f"Turn {turn.turn_number}:\n"
            f"- Question: {turn.question}\n"
            f"- Intent: {turn.intent_summary}\n"
            f"- SQL: {turn.generated_sql}\n"
            f"- Result preview: {preview_json}\n"
            f"- Answer: {turn.explanation}"
        )

    return "\n\n".join(blocks)


def save_conversation_turn(
    db: Session,
    dataset_id: UUID,
    conversation: Conversation | None,
    question: str,
    response: NLQueryResponse,
    mode: str,
) -> Conversation:
    """
    Create the conversation if needed (only after a successful query) and persist
    the completed Q&A turn.
    """
    if conversation is None:
        title = question.strip()[:80]
        conversation = Conversation(dataset_id=dataset_id, title=title)
        db.add(conversation)
        db.flush()

    current_max = db.scalar(
        select(func.max(ConversationMessage.turn_number)).where(
            ConversationMessage.conversation_id == conversation.id
        )
    )
    turn_number = (current_max or 0) + 1

    message = ConversationMessage(
        conversation_id=conversation.id,
        turn_number=turn_number,
        mode=mode,
        question=question,
        intent_summary=response.intent_summary,
        generated_sql=response.generated_sql,
        explanation=response.explanation,
        result_preview=_to_json_safe(response.rows[:MAX_PREVIEW_ROWS]),
        chart_spec=response.chart.model_dump() if response.chart else None,
    )
    db.add(message)
    db.commit()
    db.refresh(conversation)
    return conversation


def list_dataset_conversations(db: Session, dataset_id: UUID) -> list[Conversation]:
    stmt = (
        select(Conversation)
        .where(Conversation.dataset_id == dataset_id)
        .order_by(Conversation.created_at.desc())
    )
    return list(db.scalars(stmt).all())


def get_conversation_detail(
    db: Session,
    dataset_id: UUID,
    conversation_id: UUID,
) -> Conversation:
    return get_existing_conversation(db, dataset_id, conversation_id)


def delete_conversation(
    db: Session,
    dataset_id: UUID,
    conversation_id: UUID,
) -> None:
    """Delete a conversation scoped to dataset_id (cascades child messages)."""
    conversation = get_existing_conversation(db, dataset_id, conversation_id)
    db.delete(conversation)
    db.commit()