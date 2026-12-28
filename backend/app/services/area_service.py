"""The areas of the overview: food (kochma), car (fahrma), tasks (machma), habits of past days (pomale)
and shared money (teilma). What everyday life needs is read and changed here; setting up and
everything rare stays in the app.

Looking at the plan of meals, the shopping list and one's habits works with every key that may read.
Everything else needs a connected app (connect_service.py): the person has confirmed there what may
be done, and the app sees who does it. Without that the answer is 409 `app_not_connected`.

Nothing is kept here: the pages ask the app itself, and what is changed is dropped from what the day
and the week remember (app_call.py).
"""

import asyncio
from datetime import date, timedelta

import httpx
from fastapi import status
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models.user import User
from app.schemas import areas
from app.services import app_call
from app.services.app_call import call, change, find
from app.services.source_kinds import entry_path
from app.services.today_service import Fetch

Transport = httpx.AsyncBaseTransport | None

# All recipes of a household in one answer
MAX_RECIPES_BYTES = 4 * 1024 * 1024
# How far ahead reservations are shown
RESERVATION_DAYS = 60
# Days of habits at once: this week and the one before
HABIT_DAYS = 14


def _parse[Answer: BaseModel](model: type[Answer], data: object, fetch: Fetch) -> Answer:
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise app_call.no_answer(fetch.base.name) from exc


# --- Food -------------------------------------------------------------------------------------


async def kitchen_week(db: Session, user: User, source_id: int, week: date | None, transport: Transport):
    """A week of the plan, Monday to Sunday."""
    fetch = find(db, user, source_id, "kochma", "plan")
    params = {"week": week.isoformat()} if week else None
    read = _parse(areas.KitchenWeek, await call(fetch, params=params, transport=transport), fetch)
    for entry in read.entries:
        entry.path = entry_path("kochma", fetch.group_id, "recipe", entry.recipe and entry.recipe.id)
    return read


async def recipes(db: Session, user: User, source_id: int, transport: Transport) -> list[areas.Recipe]:
    fetch = find(db, user, source_id, "kochma", "recipes", "kitchen")
    answer = await call(fetch, transport=transport, limit=MAX_RECIPES_BYTES)
    if not isinstance(answer, list):
        raise app_call.no_answer(fetch.base.name)
    return [_parse(areas.Recipe, item, fetch) for item in answer]


async def add_meal(db: Session, user: User, source_id: int, data: areas.MealWrite, transport: Transport) -> None:
    fetch = find(db, user, source_id, "kochma", "plan/entries", "kitchen")
    await change(user, fetch, "POST", body=_meal(data), once=data.once, transport=transport)


def _meal(data: areas.MealWrite) -> dict:
    kind = {"kind": "recipe"} if data.recipe_id is not None else {"kind": "note"}
    return kind | data.model_dump(mode="json", exclude={"once"}, exclude_none=True)


async def change_meal(
    db: Session, user: User, source_id: int, entry_id: int, data: areas.MealUpdate, transport: Transport
) -> None:
    """Another day, another meal of the day, more or fewer portions."""
    fetch = find(db, user, source_id, "kochma", f"plan/entries/{entry_id}", "kitchen")
    await change(user, fetch, "PATCH", body=data.model_dump(mode="json", exclude_unset=True), transport=transport)


async def swap_meal(
    db: Session, user: User, source_id: int, entry_id: int, data: areas.MealWrite, transport: Transport
) -> None:
    """Something else instead: the new meal first, so that a lost connection leaves two and never none.
    Sent again, the new one is not entered twice, and one that is gone already is what was wanted."""
    await add_meal(db, user, source_id, data, transport)
    try:
        await remove_meal(db, user, source_id, entry_id, transport)
    except AppError as exc:
        if exc.code != "entry_changed":
            raise


async def remove_meal(db: Session, user: User, source_id: int, entry_id: int, transport: Transport) -> None:
    fetch = find(db, user, source_id, "kochma", f"plan/entries/{entry_id}", "kitchen")
    await change(user, fetch, "DELETE", transport=transport)


async def shopping_list(db: Session, user: User, source_id: int, transport: Transport) -> areas.ShoppingList:
    fetch = find(db, user, source_id, "kochma", "shopping")
    return _parse(areas.ShoppingList, await call(fetch, transport=transport), fetch)


async def change_shopping(
    db: Session, user: User, source_id: int, item_id: int, data: areas.ShoppingUpdate, transport: Transport
) -> None:
    """The line as it is typed now."""
    fetch = find(db, user, source_id, "kochma", f"shopping/{item_id}", "kitchen")
    await change(user, fetch, "PATCH", body=data.model_dump(), transport=transport)


async def remove_shopping(db: Session, user: User, source_id: int, item_id: int, transport: Transport) -> None:
    fetch = find(db, user, source_id, "kochma", f"shopping/{item_id}", "kitchen")
    await change(user, fetch, "DELETE", transport=transport)


# --- Car --------------------------------------------------------------------------------------


async def car(db: Session, user: User, source_id: int, transport: Transport) -> areas.CarRead:
    fetch = find(db, user, source_id, "fahrma", "drive", "drive")
    drive = _parse(areas.DriveIn, await call(fetch, transport=transport), fetch)
    until = drive.today + timedelta(days=RESERVATION_DAYS)
    listed = find(db, user, source_id, "fahrma", "reservations", "drive")
    params = {"from": drive.today.isoformat(), "to": until.isoformat()}
    reservations = await call(listed, params=params, transport=transport)
    return _parse(areas.CarRead, drive.model_dump() | {"reservations": reservations}, fetch)


async def reserve(
    db: Session,
    user: User,
    source_id: int,
    data: areas.ReservationWrite,
    transport: Transport,
    reservation_id: int | None = None,
) -> None:
    """A new reservation or, with its number, a changed one. The car is free only once: sent twice, the
    second one is refused."""
    path = "reservations" if reservation_id is None else f"reservations/{reservation_id}"
    fetch = find(db, user, source_id, "fahrma", path, "drive")
    method = "POST" if reservation_id is None else "PUT"
    await change(user, fetch, method, body=data.model_dump(mode="json"), transport=transport)


async def remove_reservation(
    db: Session, user: User, source_id: int, reservation_id: int, transport: Transport
) -> None:
    fetch = find(db, user, source_id, "fahrma", f"reservations/{reservation_id}", "drive")
    await change(user, fetch, "DELETE", transport=transport)


async def set_off(db: Session, user: User, source_id: int, data: areas.TripStart, transport: Transport) -> None:
    fetch = find(db, user, source_id, "fahrma", "trips", "drive")
    body = data.model_dump(mode="json", include={"car_id", "date", "start_km", "note"})
    body["shares"] = [{"user_id": person, "weight": 1} for person in dict.fromkeys(data.people)]
    await change(user, fetch, "POST", body=body, once=data.once, transport=transport)


async def come_back(
    db: Session, user: User, source_id: int, trip_id: int, data: areas.TripFinish, transport: Transport
) -> None:
    fetch = find(db, user, source_id, "fahrma", f"trips/{trip_id}/finish", "drive")
    await change(user, fetch, "POST", body={"end_km": data.end_km}, once=data.once, transport=transport)


# --- Tasks ------------------------------------------------------------------------------------


async def board(db: Session, user: User, source_id: int, transport: Transport) -> areas.BoardRead:
    """Every open task of the household with its lists, and who lives there."""
    fetch = find(db, user, source_id, "machma", "board", "tasks")
    day = find(db, user, source_id, "machma", "today", "tasks")
    tasks, today = await asyncio.gather(call(fetch, transport=transport), call(day, transport=transport))
    read = _parse(areas.BoardIn, tasks, fetch)
    lists = [entry for entry in read.lists if not entry.archived]
    shown = {entry.id for entry in lists}
    for task in read.tasks:
        task.path = entry_path("machma", fetch.group_id, "task", task.id)
    return areas.BoardRead(
        today=read.today,
        lists=lists,
        tasks=[task for task in read.tasks if task.status != "closed" and task.list_id in shown],
        people=_parse(areas.PeopleIn, today, fetch).people,
    )


async def add_task(db: Session, user: User, source_id: int, data: areas.TaskCreate, transport: Transport) -> None:
    fetch = find(db, user, source_id, "machma", "tasks", "tasks")
    body: dict = {"list_id": data.list_id, "title": data.title, "note": (data.note or "").strip() or None}
    day = data.due_on.isoformat() if data.due_on else None
    if data.repeat == "once":
        body["due_on"] = day
    else:
        # The series starts on its first day and keeps that weekday or day of the month
        body |= {"rule": {"freq": data.repeat}, "anchor_on": day}
    if data.assignee_id is not None:
        body |= {"assign_mode": "person", "assignee_id": data.assignee_id}
    await change(user, fetch, "POST", body=body, once=data.once, transport=transport)


async def change_task(
    db: Session, user: User, source_id: int, task_id: int, data: areas.TaskUpdate, transport: Transport
) -> None:
    fetch = find(db, user, source_id, "machma", f"tasks/{task_id}", "tasks")
    await change(user, fetch, "PATCH", body=data.model_dump(mode="json", exclude_unset=True), transport=transport)


async def postpone_task(
    db: Session, user: User, source_id: int, task_id: int, data: areas.TaskPostpone, transport: Transport
) -> None:
    fetch = find(db, user, source_id, "machma", f"tasks/{task_id}/postpone", "tasks")
    await change(user, fetch, "POST", body=data.model_dump(mode="json"), transport=transport)


async def log_task(
    db: Session, user: User, source_id: int, task_id: int, data: areas.TaskSkip, transport: Transport
) -> areas.TaskLogged:
    """Ticked off or, for a date that falls out, skipped. Also what is not due yet or has no date: the
    ticks of a day (write_service.set_chore) are for what is due."""
    what = "done" if isinstance(data, areas.TaskDone) else "skip"
    fetch = find(db, user, source_id, "machma", f"tasks/{task_id}/{what}", "tasks")
    body = data.model_dump(mode="json", exclude={"once"}, exclude_none=True)
    answer = await change(user, fetch, "POST", body=body, once=data.once, transport=transport)
    return areas.TaskLogged(entry_id=_parse(areas.LoggedIn, answer, fetch).completion.id)


async def undo_task(db: Session, user: User, source_id: int, entry_id: int, transport: Transport) -> None:
    """Takes the tick or the skipped date back, as long as nothing else has happened to the task."""
    fetch = find(db, user, source_id, "machma", f"completions/{entry_id}/undo", "tasks")
    await change(user, fetch, "POST", transport=transport)


async def hand_over_task(
    db: Session, user: User, source_id: int, task_id: int, data: areas.TaskHandOver, transport: Transport
) -> None:
    """Somebody else does it: with turns it is their turn now and the order goes on from them, otherwise
    the task is theirs, or anyone's."""
    fetch = find(db, user, source_id, "machma", f"tasks/{task_id}", "tasks")
    body: dict = {"version": data.version}
    if data.assign_mode == "rotation":
        body["next_user_id"] = data.user_id
    elif data.user_id is not None:
        body |= {"assign_mode": "person", "assignee_id": data.user_id}
    else:
        body["assign_mode"] = "open"
    await change(user, fetch, "PATCH", body=body, transport=transport)


# --- Habits -----------------------------------------------------------------------------------


async def habits(
    db: Session, user: User, source_id: int, start: date, end: date, transport: Transport
) -> areas.HabitsRead:
    """The person's habits day by day; they are ticked off with write_service.set_habit."""
    if not 0 <= (end - start).days < HABIT_DAYS:
        raise AppError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "range_too_long",
            f"At most {HABIT_DAYS} days at once",
            max=HABIT_DAYS,
        )
    fetch = find(db, user, source_id, "pomale", "days")
    params = {"from": start.isoformat(), "to": end.isoformat()}
    read = _parse(areas.HabitsRead, await call(fetch, params=params, transport=transport), fetch)
    # pomale answers with whole weeks where a weekly goal needs them
    return areas.HabitsRead(
        today=read.today,
        habits=[
            habit.model_copy(update={"days": [day for day in habit.days if start <= day.date <= end]})
            for habit in read.habits
            if not habit.archived
        ],
    )


# --- Money ------------------------------------------------------------------------------------


async def shared(db: Session, user: User, source_id: int, transport: Transport) -> areas.SharedRead:
    fetch = find(db, user, source_id, "teilma", "groups", "groups")
    return _parse(areas.SharedRead, await call(fetch, transport=transport), fetch)


async def add_expense(db: Session, user: User, source_id: int, data: areas.ExpenseWrite, transport: Transport) -> None:
    fetch = find(db, user, source_id, "teilma", f"groups/{data.group_id}/expenses", "groups")
    body = data.model_dump(mode="json", exclude={"group_id", "once"}, exclude_none=True)
    await change(user, fetch, "POST", body=body, once=data.once, transport=transport)
