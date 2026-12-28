"""One request to one app for somebody who looks at an area or changes something (area_service.py,
write_service.py), with the key that counts for them (source_access.py).

What the app refuses becomes one of this app's own messages. Some of its codes say something the
person can act on (the car is taken at that time) and have a message of their own here (`SAID`);
everything else is "the entry has changed", "the key may not do that" or "no answer". No text from
an app or from httpx reaches the browser, and never a 401: that would be about the session here.
"""

import asyncio
import json
import logging

import httpx
from fastapi import status
from sqlalchemy.orm import Session

from app import __version__
from app.config import APP_NAME
from app.errors import AppError
from app.models.user import User
from app.services import today_service
from app.services.source_kinds import KINDS, address
from app.services.today_service import MAX_RESPONSE_BYTES, TIMEOUT_SECONDS, Fetch, SourceError, plan_sources

logger = logging.getLogger(__name__)

# (kind, the app's code) → the code here
SAID: dict[tuple[str, str], str] = {
    ("fahrma", "reservation_overlap"): "car_taken",
    ("fahrma", "reservation_not_yours"): "reservation_not_yours",
    ("fahrma", "reservation_ended"): "reservation_over",
    ("fahrma", "reservation_in_past"): "reservation_over",
    ("fahrma", "reservation_too_long"): "reservation_too_long",
    ("fahrma", "invalid_local_time"): "time_not_there",
    ("fahrma", "trip_running"): "trip_running",
    ("fahrma", "trip_overlap"): "km_do_not_fit",
    ("fahrma", "start_before_car_start"): "km_do_not_fit",
    ("fahrma", "end_before_start"): "km_do_not_fit",
    ("machma", "postpone_in_past"): "day_over",
    ("kochma", "prep_servings"): "meal_cooked_ahead",
    ("kochma", "prep_after_meal"): "meal_cooked_ahead",
    ("kochma", "prep_before_cook"): "meal_cooked_ahead",
    ("kochma", "prep_cooked"): "meal_cooked_ahead",
}
MESSAGES = {
    "car_taken": "The car is reserved at that time",
    "reservation_not_yours": "Only the person it is for and whoever entered it can change it",
    "reservation_over": "This reservation is over",
    "reservation_too_long": "The reservation is too long",
    "time_not_there": "This time does not exist: the clocks change",
    "trip_running": "Another trip of this car is still running",
    "km_do_not_fit": "The odometer does not fit the other trips",
    "day_over": "Pick today or a later day",
    "meal_cooked_ahead": "Something is cooked ahead for or from this meal; change it in the app",
}


def no_answer(name: str) -> AppError:
    return AppError(status.HTTP_502_BAD_GATEWAY, "app_no_answer", "The app did not answer", app=name)


def _code(body: bytes) -> str | None:
    """The code an app of the suite gives with a refusal: {"detail": {"code": …}}."""
    try:
        code = json.loads(body)["detail"]["code"]
    except (ValueError, KeyError, TypeError):
        return None
    return code if isinstance(code, str) else None


def refused(status_code: int, body: bytes, fetch: Fetch) -> AppError:
    base = fetch.base
    if status_code == 401:
        return AppError(status.HTTP_409_CONFLICT, "app_key_refused", "The app refused the key", app=base.name)
    said = SAID.get((base.kind, _code(body) or ""))
    if said is not None:
        return AppError(status.HTTP_409_CONFLICT, said, MESSAGES[said], app=base.name)
    if status_code == 403:
        return AppError(
            status.HTTP_409_CONFLICT,
            "app_key_read_only",
            "The key may not do this",
            app=base.name,
            kind=base.kind,
            holder=base.key_holder,
        )
    if status_code in (404, 409, 422):
        return AppError(status.HTTP_409_CONFLICT, "entry_changed", "The entry has changed in the app", app=base.name)
    return no_answer(base.name)


def find(db: Session, user: User, source_id: int, kind: str | None, path: str, scope: str | None = None) -> Fetch:
    """The app with this number, ready to be asked. `kind`: which app it has to be; `scope`: what
    somebody has to have confirmed in the app, so only a connected key will do."""
    plan = plan_sources(db, user, lambda kind_of, group_id: address(kind_of, group_id, path))
    # What is missing stands in the plan as it is; an app or a calendar to be asked carries it
    found = next((item for item in plan if getattr(item, "base", item).id == source_id), None)
    if found is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "source_not_found", "App not found")
    base = getattr(found, "base", found)
    if kind is not None and base.kind != kind:
        raise AppError(status.HTTP_409_CONFLICT, "app_not_ready", "This app cannot do that")
    if scope is not None and scope not in (base.scopes or []):
        raise AppError(status.HTTP_409_CONFLICT, "app_not_connected", "Connect the app first", app=base.name)
    if not isinstance(found, Fetch):
        raise AppError(status.HTTP_409_CONFLICT, "app_not_ready", "Nothing can be changed in this app from here")
    return found


def forget(user: User, fetch: Fetch) -> None:
    """What was read before is dropped, so the next look asks the app again: for everyone who sees
    it. Only habits are nobody else's."""
    today_service.forget(source_id=fetch.base.id, user_id=user.id if fetch.base.kind == "pomale" else None)


async def call(
    fetch: Fetch,
    method: str = "GET",
    *,
    body: dict | None = None,
    params: dict[str, str] | None = None,
    once: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    limit: int = MAX_RESPONSE_BYTES,
) -> object:
    """The app's answer. `once` was chosen by the browser for this one entry: sent again after a
    lost answer, the app enters it only once."""
    headers = {
        "Authorization": f"Bearer {fetch.key}",
        "Accept": "application/json",
        "User-Agent": f"{APP_NAME}/{__version__}",
    }
    if once:
        headers["Idempotency-Key"] = once
    try:
        status_code, answer = await asyncio.wait_for(
            _request(fetch, method, body, params, headers, transport, limit), TIMEOUT_SECONDS
        )
    except (TimeoutError, httpx.HTTPError, SourceError) as exc:
        logger.info("%s: %s without an answer, %s", fetch.base.name, method, type(exc).__name__)
        raise no_answer(fetch.base.name) from exc
    if status_code not in (200, 201, 204):
        logger.info("%s: %s refused, HTTP %s", fetch.base.name, method, status_code)
        raise refused(status_code, answer, fetch)
    if status_code == 204 or not answer:
        return None
    try:
        return json.loads(answer)
    except ValueError as exc:
        raise no_answer(fetch.base.name) from exc


async def _request(
    fetch: Fetch,
    method: str,
    body: dict | None,
    params: dict[str, str] | None,
    headers: dict[str, str],
    transport: httpx.AsyncBaseTransport | None,
    limit: int,
) -> tuple[int, bytes]:
    timeout = httpx.Timeout(TIMEOUT_SECONDS)
    async with (
        httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport) as client,
        client.stream(method, fetch.url, json=body, params=params, headers=headers) as response,
    ):
        return response.status_code, await today_service.read_body(response, limit)


async def change(
    user: User,
    fetch: Fetch,
    method: str,
    *,
    body: dict | None = None,
    once: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> object:
    """A call that changes something. Also without an answer it may have arrived: ask again instead of
    showing what was."""
    try:
        return await call(fetch, method, body=body, once=once, transport=transport)
    finally:
        forget(user, fetch)


def may_write(fetch: Fetch, what: str) -> None:
    """What an entered key can do as well, see `Kind.writes`; the app itself checks the key."""
    if KINDS[fetch.base.kind].writes != what:
        raise AppError(status.HTTP_409_CONFLICT, "app_not_ready", "Nothing can be changed in this app from here")
