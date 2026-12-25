from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.analytics.query_engine import build_and_execute_query
from app.analytics.sql_validator import SQLValidationError
from app.analytics.stats_engine import (
    compute_correlations,
    compute_timeseries,
    load_table_as_dataframe,
)
from app.api.auth import get_current_user
from app.api.deps import enforce_llm_rate_limit, get_owned_dataset
from app.core.database import get_db, get_readonly_db
from app.llm.factory import get_llm_provider
from app.models.user import User
from app.schemas.analytics import (
    AnalyticsQueryRequest,
    AnalyticsQueryResponse,
    CorrelationMethod,
    CorrelationResponse,
    TimeSeriesRequest,
    TimeSeriesResponse,
)
from app.schemas.nl_query import (
    ConversationDetail,
    ConversationSummary,
    NLQueryRequest,
    NLQueryResponse,
)
from app.services.conversation_service import (
    build_conversation_context,
    delete_conversation,
    get_conversation_detail,
    get_existing_conversation,
    list_dataset_conversations,
    save_conversation_turn,
)
from app.services.nl_analytics_service import (
    answer_natural_language_question,
    answer_question_with_sql,
)

router = APIRouter(prefix="/api/datasets", tags=["Analytics"])


@router.post(
    "/{dataset_id}/query",
    response_model=AnalyticsQueryResponse,
    status_code=status.HTTP_200_OK,
)
def query_dataset(
    dataset_id: UUID,
    request: AnalyticsQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Execute a structured, parameterized analytical query (filters, groupings,
    aggregations, sorting, and limit) against an owned dataset.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    try:
        generated_sql, columns, rows = build_and_execute_query(
            db=db,
            table_name=dataset.table_name,
            query=request,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Query execution failed: {exc.__class__.__name__}",
        ) from exc

    return AnalyticsQueryResponse(
        dataset_id=str(dataset_id),
        generated_sql=generated_sql,
        row_count=len(rows),
        columns=columns,
        rows=rows,
    )


@router.get(
    "/{dataset_id}/correlations",
    response_model=CorrelationResponse,
    status_code=status.HTTP_200_OK,
)
def get_dataset_correlations(
    dataset_id: UUID,
    method: CorrelationMethod = Query(default="pearson"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Compute a correlation matrix and top correlated pairs across numeric columns.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    try:
        df = load_table_as_dataframe(db, dataset.table_name)
        numeric_cols, matrix, top_pairs = compute_correlations(df, method=method)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return CorrelationResponse(
        dataset_id=str(dataset_id),
        method=method,
        numeric_columns=numeric_cols,
        matrix=matrix,
        top_pairs=top_pairs,
    )


@router.post(
    "/{dataset_id}/timeseries",
    response_model=TimeSeriesResponse,
    status_code=status.HTTP_200_OK,
)
def get_dataset_timeseries(
    dataset_id: UUID,
    request: TimeSeriesRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Resample a numeric column over a date column at the requested frequency.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    try:
        df = load_table_as_dataframe(db, dataset.table_name)
        points = compute_timeseries(
            df=df,
            date_column=request.date_column,
            value_column=request.value_column,
            freq=request.freq,
            agg=request.agg,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return TimeSeriesResponse(
        dataset_id=str(dataset_id),
        date_column=request.date_column,
        value_column=request.value_column,
        freq=request.freq,
        agg=request.agg,
        points=points,
    )


@router.post(
    "/{dataset_id}/ask",
    response_model=NLQueryResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(enforce_llm_rate_limit)],
)
def ask_dataset_question(
    dataset_id: UUID,
    request: NLQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Answer a natural-language question (with optional follow-up conversation context)
    using a controlled LLM -> structured analytical plan -> parameterized SQL pipeline.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    conversation = None
    conversation_context = ""
    if request.conversation_id is not None:
        try:
            conversation = get_existing_conversation(
                db, dataset_id, request.conversation_id
            )
            conversation_context = build_conversation_context(db, conversation.id)
        except LookupError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    try:
        llm = get_llm_provider()
        response = answer_natural_language_question(
            db=db,
            dataset=dataset,
            question=request.question,
            llm=llm,
            conversation_context=conversation_context,
        )
        saved_conv = save_conversation_turn(
            db=db,
            dataset_id=dataset_id,
            conversation=conversation,
            question=request.question,
            response=response,
            mode="plan",
        )
        response.conversation_id = saved_conv.id
        return response
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"LLM pipeline failed: {exc.__class__.__name__}: {exc}",
        ) from exc


@router.post(
    "/{dataset_id}/ask-sql",
    response_model=NLQueryResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(enforce_llm_rate_limit)],
)
def ask_dataset_with_sql(
    dataset_id: UUID,
    request: NLQueryRequest,
    db: Session = Depends(get_db),
    readonly_db: Session = Depends(get_readonly_db),
    current_user: User = Depends(get_current_user),
):
    """
    Answer a complex natural-language question (with optional follow-up conversation context)
    by generating PostgreSQL SQL, validating its AST, and executing it read-only.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    conversation = None
    conversation_context = ""
    if request.conversation_id is not None:
        try:
            conversation = get_existing_conversation(
                db, dataset_id, request.conversation_id
            )
            conversation_context = build_conversation_context(db, conversation.id)
        except LookupError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    try:
        llm = get_llm_provider()
        response = answer_question_with_sql(
            db=db,
            readonly_db=readonly_db,
            dataset=dataset,
            question=request.question,
            llm=llm,
            conversation_context=conversation_context,
        )
        saved_conv = save_conversation_turn(
            db=db,
            dataset_id=dataset_id,
            conversation=conversation,
            question=request.question,
            response=response,
            mode="sql",
        )
        response.conversation_id = saved_conv.id
        return response
    except (SQLValidationError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"SQL execution failed: {exc.__class__.__name__}",
        ) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"LLM SQL pipeline failed: {exc.__class__.__name__}: {exc}",
        ) from exc


@router.get(
    "/{dataset_id}/conversations",
    response_model=list[ConversationSummary],
    status_code=status.HTTP_200_OK,
)
def get_conversations(
    dataset_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List saved analytics conversations for a dataset, newest first."""
    get_owned_dataset(dataset_id, current_user, db)
    return list_dataset_conversations(db, dataset_id)


@router.get(
    "/{dataset_id}/conversations/{conversation_id}",
    response_model=ConversationDetail,
    status_code=status.HTTP_200_OK,
)
def get_conversation(
    dataset_id: UUID,
    conversation_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return full turn-by-turn history for a specific dataset conversation."""
    get_owned_dataset(dataset_id, current_user, db)
    try:
        return get_conversation_detail(db, dataset_id, conversation_id)
    except LookupError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.delete(
    "/{dataset_id}/conversations/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_conversation(
    dataset_id: UUID,
    conversation_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a saved conversation and all of its messages for an owned dataset."""
    get_owned_dataset(dataset_id, current_user, db)
    try:
        delete_conversation(db, dataset_id, conversation_id)
    except LookupError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)