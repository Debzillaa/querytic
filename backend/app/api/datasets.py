from pathlib import Path
import re
import tempfile
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.analytics.stats_engine import load_table_as_dataframe
from app.api.auth import get_current_user
from app.api.deps import get_owned_dataset
from app.core.database import get_db
from app.models.dataset import Dataset
from app.models.user import User
from app.schemas.dataset import (
    DatasetProfileResponse,
    DatasetSummary,
    DatasetUploadResponse,
)
from app.services.dataset_service import (
    load_csv,
    sanitize_column_names,
    save_dataframe_to_postgres,
)
from app.services.profiling_service import generate_dataset_profile

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])

LEGACY_DATA_DIR = Path(__file__).resolve().parents[3] / "data"
SAFE_TABLE_NAME_PATTERN = re.compile(r"^ds_[a-zA-Z0-9_]+$")

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB limit
CHUNK_SIZE = 1024 * 1024  # Read 1 MB at a time


@router.get(
    "",
    response_model=list[DatasetSummary],
    status_code=status.HTTP_200_OK,
)
def list_datasets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return the authenticated user's uploaded datasets ordered by most recent first.
    """
    stmt = (
        select(Dataset)
        .where(Dataset.owner_id == current_user.id)
        .order_by(Dataset.created_at.desc())
    )
    return db.scalars(stmt).all()


@router.post(
    "/upload",
    response_model=DatasetUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_dataset(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Upload a CSV dataset, validate it via a temporary file, persist rows and
    metadata in PostgreSQL scoped to the authenticated user, and discard the temp file.
    """
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are currently supported.",
        )

    dataset_uuid = uuid4()
    dataset_id = str(dataset_uuid)
    table_name = f"ds_{dataset_uuid.hex}"
    total_bytes = 0
    temp_path: Path | None = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="wb", suffix=".csv", delete=False
        ) as buffer:
            temp_path = Path(buffer.name)
            while chunk := await file.read(CHUNK_SIZE):
                total_bytes += len(chunk)
                if total_bytes > MAX_FILE_SIZE_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail="File exceeds the 10 MB size limit.",
                    )
                buffer.write(chunk)

        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is empty.",
            )

        try:
            df = load_csv(temp_path)
            df.columns = sanitize_column_names(df.columns.tolist())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

        try:
            save_dataframe_to_postgres(df, table_name, db)
            dataset_record = Dataset(
                id=dataset_uuid,
                owner_id=current_user.id,
                original_filename=file.filename,
                table_name=table_name,
                size_bytes=total_bytes,
                row_count=len(df),
                column_count=len(df.columns),
            )
            db.add(dataset_record)
            db.commit()
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to store dataset in database.",
            ) from exc

        return DatasetUploadResponse(
            dataset_id=dataset_id,
            original_filename=file.filename,
            table_name=table_name,
            size_bytes=total_bytes,
            row_count=len(df),
            column_count=len(df.columns),
            columns=df.columns.tolist(),
            status="uploaded",
        )
    finally:
        await file.close()
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)


@router.get(
    "/{dataset_id}/profile",
    response_model=DatasetProfileResponse,
    status_code=status.HTTP_200_OK,
)
def get_dataset_profile(
    dataset_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Generate and return a statistical profile directly from PostgreSQL for an
    uploaded dataset owned by the authenticated user.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    try:
        df = load_table_as_dataframe(db, dataset.table_name)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load dataset from database: {exc.__class__.__name__}",
        ) from exc

    return generate_dataset_profile(df, str(dataset_id))


@router.delete(
    "/{dataset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_dataset(
    dataset_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Delete an owned dataset, dropping its PostgreSQL table and cascading all
    associated conversations and messages in a single transaction.
    """
    dataset = get_owned_dataset(dataset_id, current_user, db)

    if not SAFE_TABLE_NAME_PATTERN.fullmatch(dataset.table_name):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Dataset table identifier failed safety validation.",
        )

    try:
        db.execute(text(f'DROP TABLE IF EXISTS "{dataset.table_name}"'))
        db.delete(dataset)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete dataset: {exc.__class__.__name__}",
        ) from exc

    # Best-effort cleanup for CSVs uploaded prior to stateless storage
    legacy_csv = LEGACY_DATA_DIR / f"{dataset_id}.csv"
    if legacy_csv.exists():
        legacy_csv.unlink(missing_ok=True)

    return Response(status_code=status.HTTP_204_NO_CONTENT)