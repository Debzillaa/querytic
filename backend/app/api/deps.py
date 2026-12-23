from uuid import UUID

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.core.rate_limit import llm_rate_limiter
from app.models.dataset import Dataset
from app.models.user import User


def get_owned_dataset(
    dataset_id: UUID,
    current_user: User,
    db: Session,
) -> Dataset:
    """
    Fetch a dataset and verify ownership. Returns 404 for both missing datasets
    and datasets owned by another user to prevent UUID enumeration (IDOR).
    """
    dataset = db.get(Dataset, dataset_id)
    if dataset is None or dataset.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dataset '{dataset_id}' not found.",
        )
    return dataset


def enforce_llm_rate_limit(
    current_user: User = Depends(get_current_user),
) -> None:
    """Throttle expensive LLM-backed endpoints per authenticated user."""
    llm_rate_limiter.check(f"llm:{current_user.id}")