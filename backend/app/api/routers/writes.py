"""Ticking off a habit and a task, and the shopping list: see app.services.write_service."""

import httpx
from fastapi import APIRouter, Depends, Path, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_user
from app.api.routers.today import get_transport
from app.db.database import get_db
from app.models.user import User
from app.schemas.writes import BoughtWrite, ChoreWrite, HabitWrite, ShoppingAdd
from app.services import write_service

router = APIRouter()


@router.put("/{source_id}/habits/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def set_habit(
    data: HabitWrite,
    source_id: int,
    habit_id: int = Path(ge=1),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """Tick off a habit of the person, set its amount, or take that back. pomale needs a key that may
    check off (`app_key_read_only` otherwise)."""
    await write_service.set_habit(db, user, source_id, habit_id, data.date, data.done, data.value, transport)


@router.put("/{source_id}/shopping/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def set_bought(
    data: BoughtWrite,
    source_id: int,
    item_id: int = Path(ge=1),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """A line of the shopping list is in the basket, or not after all."""
    await write_service.set_bought(db, user, source_id, item_id, data.checked, transport)


@router.put("/{source_id}/chores/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def set_chore(
    data: ChoreWrite,
    source_id: int,
    task_id: int = Path(ge=1),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """A task of the household is done, or not after all. machma needs a key that may tick off."""
    await write_service.set_chore(db, user, source_id, task_id, data.due_on, data.done, data.done_by, transport)


@router.post("/{source_id}/shopping", status_code=status.HTTP_204_NO_CONTENT)
async def add_shopping(
    data: ShoppingAdd,
    source_id: int,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """One more line, as it is typed ("2 l milk")."""
    await write_service.add_shopping(db, user, source_id, data.text, data.once, transport)
