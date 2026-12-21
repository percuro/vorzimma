"""The three things the overview changes in the apps: a habit is ticked off (pomale), a line of the
shopping list is bought or added (kochma), a task of the household is done (machma). Everything else
is done in the app itself.

The key decides: pomale wants the scope checkin, kochma the scope shopping, machma the scope tick.
With a key that may only read the app refuses, and the page says which key it takes. What was read
before is dropped, so the next look asks the app again. No error text from an app or from httpx reaches the browser.
"""

import asyncio
import logging
from datetime import date
from typing import Literal

import httpx
from fastapi import status
from sqlalchemy.orm import Session

from app import __version__
from app.config import APP_NAME
from app.errors import AppError
from app.models.user import User
from app.services import today_service
from app.services.source_kinds import KINDS, address
from app.services.today_service import TIMEOUT_SECONDS, Fetch, plan_sources

logger = logging.getLogger(__name__)


def _failed(name: str) -> AppError:
    return AppError(status.HTTP_502_BAD_GATEWAY, "app_no_answer", "The app did not answer", app=name)


def _refused(code: int, fetch: Fetch) -> AppError:
    """What an app's refusal means here. Never 401: that would be about the session on this page."""
    name = fetch.base.name
    if code == 401:
        return AppError(status.HTTP_409_CONFLICT, "app_key_refused", "The app refused the key", app=name)
    if code == 403:
        return AppError(
            status.HTTP_409_CONFLICT,
            "app_key_read_only",
            "The key may only read",
            app=name,
            kind=fetch.base.kind,
            holder=fetch.base.key_holder,
        )
    if code in (404, 409, 422):
        return AppError(status.HTTP_409_CONFLICT, "entry_changed", "The entry has changed in the app", app=name)
    return _failed(name)


async def _send(
    db: Session,
    user: User,
    source_id: int,
    what: Literal["habits", "shopping", "chores"],
    method: str,
    path: str,
    body: dict | None,
    transport: httpx.AsyncBaseTransport | None,
    headers: dict[str, str] | None = None,
) -> None:
    plan = plan_sources(db, user, lambda kind, group_id: address(kind, group_id, path))
    fetch = next((item for item in plan if (item if not isinstance(item, Fetch) else item.base).id == source_id), None)
    if fetch is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "source_not_found", "App not found")
    if not isinstance(fetch, Fetch) or KINDS[fetch.base.kind].writes != what:
        raise AppError(status.HTTP_409_CONFLICT, "app_not_ready", "Nothing can be changed in this app from here")
    try:
        timeout = httpx.Timeout(TIMEOUT_SECONDS)
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport) as client:
            response = await asyncio.wait_for(
                client.request(
                    method,
                    fetch.url,
                    json=body,
                    headers={
                        "Authorization": f"Bearer {fetch.key}",
                        "Accept": "application/json",
                        "User-Agent": f"{APP_NAME}/{__version__}",
                        **(headers or {}),
                    },
                ),
                TIMEOUT_SECONDS,
            )
    except (TimeoutError, httpx.HTTPError) as exc:
        logger.info("%s: not written, %s", fetch.base.name, type(exc).__name__)
        # It may have arrived all the same: ask again instead of showing what was
        _forget(user, fetch)
        raise _failed(fetch.base.name) from exc
    _forget(user, fetch)
    if response.status_code not in (200, 201, 204):
        logger.info("%s: not written, HTTP %s", fetch.base.name, response.status_code)
        raise _refused(response.status_code, fetch)


def _forget(user: User, fetch: Fetch) -> None:
    # The household's list is everybody's; a person's habits are only theirs
    today_service.forget(source_id=fetch.base.id, user_id=user.id if fetch.base.key_holder == "person" else None)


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
    headers = {"Idempotency-Key": once}
    await _send(db, user, source_id, "shopping", "POST", "shopping", {"text": text}, transport, headers)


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
