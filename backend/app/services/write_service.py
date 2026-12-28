"""The things the overview changes with every key that may do it, also one that was entered by hand: a
habit is ticked off (pomale), a line of the shopping list is bought or added (kochma), a task of the
household is done (machma). Everything more needs a connected app (area_service.py).

The key decides: pomale wants the scope checkin, kochma the scope shopping, machma the scope tick.
With a key that may only read the app refuses, and the page says which key it takes.
"""

from datetime import date

import httpx
from sqlalchemy.orm import Session

from app.models.user import User
from app.services import app_call


async def _send(
    db: Session,
    user: User,
    source_id: int,
    what: str,
    method: str,
    path: str,
    body: dict | None,
    transport: httpx.AsyncBaseTransport | None,
    once: str | None = None,
) -> None:
    fetch = app_call.find(db, user, source_id, None, path)
    app_call.may_write(fetch, what)
    await app_call.change(user, fetch, method, body=body, once=once, transport=transport)


async def set_habit(
    db: Session,
    user: User,
    source_id: int,
    habit_id: int,
    day: date,
    done: bool | None,
    value: int | None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    """The state of a day, not a step: sent twice it stays the same, and it can be taken back."""
    body = {"value": value} if value is not None else {"done": bool(done)}
    path = f"habits/{habit_id}/days/{day.isoformat()}"
    await _send(db, user, source_id, "habits", "PUT", path, body, transport)


async def set_bought(
    db: Session,
    user: User,
    source_id: int,
    item_id: int,
    checked: bool,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    await _send(db, user, source_id, "shopping", "PATCH", f"shopping/{item_id}", {"checked": checked}, transport)


async def add_shopping(
    db: Session,
    user: User,
    source_id: int,
    text: str,
    once: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    """A line as it is typed; kochma adds up the same product. `once`: sent again after a lost
    answer, the line is still added only once."""
    await _send(db, user, source_id, "shopping", "POST", "shopping", {"text": text}, transport, once)


async def set_chore(
    db: Session,
    user: User,
    source_id: int,
    task_id: int,
    due_on: date,
    done: bool,
    done_by: int | None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    """The date of a task is done, or not after all: a state, so sent twice it counts once. Without
    `done_by` machma credits whose turn it is; the key belongs to the household, not to who taps."""
    path = f"tasks/{task_id}/ticks/{due_on.isoformat()}"
    body = ({"done_by": done_by} if done_by is not None else {}) if done else None
    await _send(db, user, source_id, "chores", "PUT" if done else "DELETE", path, body, transport)
