"""The areas food, car, tasks, habits and money of an app: see app.services.area_service."""

from datetime import date
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_user
from app.api.routers.today import get_transport
from app.db.database import get_db
from app.models.user import User
from app.schemas import areas
from app.services import area_service

router = APIRouter()

Person = Annotated[User, Depends(require_user)]
Db = Annotated[Session, Depends(get_db)]
Transport = Annotated[httpx.AsyncBaseTransport | None, Depends(get_transport)]
EntryId = Annotated[int, Path(ge=1)]
DONE = status.HTTP_204_NO_CONTENT


# --- Food (kochma) ----------------------------------------------------------------------------


@router.get("/{source_id}/meals", response_model=areas.KitchenWeek)
async def kitchen_week(source_id: int, user: Person, db: Db, transport: Transport, week: date | None = None):
    """The plan of meals of the week that `week` lies in; without it of this week."""
    return await area_service.kitchen_week(db, user, source_id, week, transport)


@router.get("/{source_id}/recipes", response_model=list[areas.Recipe])
async def recipes(source_id: int, user: Person, db: Db, transport: Transport):
    return await area_service.recipes(db, user, source_id, transport)


@router.post("/{source_id}/meals", status_code=DONE)
async def add_meal(source_id: int, data: areas.MealWrite, user: Person, db: Db, transport: Transport):
    await area_service.add_meal(db, user, source_id, data, transport)


@router.patch("/{source_id}/meals/{entry_id}", status_code=DONE)
async def change_meal(
    source_id: int, entry_id: EntryId, data: areas.MealUpdate, user: Person, db: Db, transport: Transport
):
    await area_service.change_meal(db, user, source_id, entry_id, data, transport)


@router.post("/{source_id}/meals/{entry_id}/swap", status_code=DONE)
async def swap_meal(
    source_id: int, entry_id: EntryId, data: areas.MealWrite, user: Person, db: Db, transport: Transport
):
    """Something else instead of this meal."""
    await area_service.swap_meal(db, user, source_id, entry_id, data, transport)


@router.delete("/{source_id}/meals/{entry_id}", status_code=DONE)
async def remove_meal(source_id: int, entry_id: EntryId, user: Person, db: Db, transport: Transport):
    await area_service.remove_meal(db, user, source_id, entry_id, transport)


@router.get("/{source_id}/shopping", response_model=areas.ShoppingList)
async def shopping_list(source_id: int, user: Person, db: Db, transport: Transport):
    """The whole list, with what is in the basket already."""
    return await area_service.shopping_list(db, user, source_id, transport)


@router.patch("/{source_id}/shopping/{item_id}", status_code=DONE)
async def change_shopping(
    source_id: int, item_id: EntryId, data: areas.ShoppingUpdate, user: Person, db: Db, transport: Transport
):
    await area_service.change_shopping(db, user, source_id, item_id, data, transport)


@router.delete("/{source_id}/shopping/{item_id}", status_code=DONE)
async def remove_shopping(source_id: int, item_id: EntryId, user: Person, db: Db, transport: Transport):
    await area_service.remove_shopping(db, user, source_id, item_id, transport)


# --- Car (fahrma) -----------------------------------------------------------------------------


@router.get("/{source_id}/car", response_model=areas.CarRead)
async def car(source_id: int, user: Person, db: Db, transport: Transport):
    """The cars with a trip that is running, who shares them, and the reservations from today on."""
    return await area_service.car(db, user, source_id, transport)


@router.post("/{source_id}/reservations", status_code=DONE)
async def reserve(source_id: int, data: areas.ReservationWrite, user: Person, db: Db, transport: Transport):
    await area_service.reserve(db, user, source_id, data, transport)


@router.put("/{source_id}/reservations/{reservation_id}", status_code=DONE)
async def change_reservation(
    source_id: int, reservation_id: EntryId, data: areas.ReservationWrite, user: Person, db: Db, transport: Transport
):
    await area_service.reserve(db, user, source_id, data, transport, reservation_id)


@router.delete("/{source_id}/reservations/{reservation_id}", status_code=DONE)
async def remove_reservation(source_id: int, reservation_id: EntryId, user: Person, db: Db, transport: Transport):
    await area_service.remove_reservation(db, user, source_id, reservation_id, transport)


@router.post("/{source_id}/trips", status_code=DONE)
async def set_off(source_id: int, data: areas.TripStart, user: Person, db: Db, transport: Transport):
    """A trip starts; it runs until somebody enters the odometer at its end."""
    await area_service.set_off(db, user, source_id, data, transport)


@router.post("/{source_id}/trips/{trip_id}/finish", status_code=DONE)
async def come_back(
    source_id: int, trip_id: EntryId, data: areas.TripFinish, user: Person, db: Db, transport: Transport
):
    await area_service.come_back(db, user, source_id, trip_id, data, transport)


# --- Tasks (machma) ---------------------------------------------------------------------------


@router.get("/{source_id}/tasks", response_model=areas.BoardRead)
async def board(source_id: int, user: Person, db: Db, transport: Transport):
    return await area_service.board(db, user, source_id, transport)


@router.post("/{source_id}/tasks", status_code=DONE)
async def add_task(source_id: int, data: areas.TaskCreate, user: Person, db: Db, transport: Transport):
    await area_service.add_task(db, user, source_id, data, transport)


@router.patch("/{source_id}/tasks/{task_id}", status_code=DONE)
async def change_task(
    source_id: int, task_id: EntryId, data: areas.TaskUpdate, user: Person, db: Db, transport: Transport
):
    await area_service.change_task(db, user, source_id, task_id, data, transport)


@router.post("/{source_id}/tasks/{task_id}/postpone", status_code=DONE)
async def postpone_task(
    source_id: int, task_id: EntryId, data: areas.TaskPostpone, user: Person, db: Db, transport: Transport
):
    await area_service.postpone_task(db, user, source_id, task_id, data, transport)


@router.post("/{source_id}/tasks/{task_id}/done", response_model=areas.TaskLogged)
async def finish_task(
    source_id: int, task_id: EntryId, data: areas.TaskDone, user: Person, db: Db, transport: Transport
):
    return await area_service.log_task(db, user, source_id, task_id, data, transport)


@router.post("/{source_id}/tasks/{task_id}/skip", response_model=areas.TaskLogged)
async def skip_task(source_id: int, task_id: EntryId, data: areas.TaskSkip, user: Person, db: Db, transport: Transport):
    """This date falls out, the next one comes: only for a task that repeats."""
    return await area_service.log_task(db, user, source_id, task_id, data, transport)


@router.post("/{source_id}/tasks/log/{entry_id}/undo", status_code=DONE)
async def undo_task(source_id: int, entry_id: EntryId, user: Person, db: Db, transport: Transport):
    """Takes a tick or a skipped date back."""
    await area_service.undo_task(db, user, source_id, entry_id, transport)


@router.post("/{source_id}/tasks/{task_id}/hand-over", status_code=DONE)
async def hand_over_task(
    source_id: int, task_id: EntryId, data: areas.TaskHandOver, user: Person, db: Db, transport: Transport
):
    await area_service.hand_over_task(db, user, source_id, task_id, data, transport)


# --- Habits (pomale) --------------------------------------------------------------------------


@router.get("/{source_id}/habits", response_model=areas.HabitsRead)
async def habits(
    source_id: int,
    user: Person,
    db: Db,
    transport: Transport,
    start: Annotated[date, Query(alias="from")],
    end: Annotated[date, Query(alias="to")],
):
    """The person's habits on each of these days, at most 14; ticked off with PUT …/habits/{id}."""
    return await area_service.habits(db, user, source_id, start, end, transport)


# --- Money (teilma) ---------------------------------------------------------------------------


@router.get("/{source_id}/shared", response_model=areas.SharedRead)
async def shared(source_id: int, user: Person, db: Db, transport: Transport):
    """The person's groups with everyone's balance, and what is open between them and each other person."""
    return await area_service.shared(db, user, source_id, transport)


@router.post("/{source_id}/expenses", status_code=DONE)
async def add_expense(source_id: int, data: areas.ExpenseWrite, user: Person, db: Db, transport: Transport):
    """Divided equally among the people named, or everyone in the group."""
    await area_service.add_expense(db, user, source_id, data, transport)
