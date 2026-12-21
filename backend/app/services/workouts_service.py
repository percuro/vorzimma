"""All workouts of a person, from rennma (GET /workouts), kept for a minute like the day.

The galaxy draws every one of them as a star, so they come in one answer. Only the person's own:
the key belongs to them, and nobody else's workouts can be asked for here.
"""

import asyncio
import logging
from typing import get_args

import httpx
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.today import ReasonLiteral, SportLiteral, TodaySource
from app.schemas.workouts import RennmaWorkoutsIn, WorkoutItem, WorkoutsRead, WorkoutsSource
from app.services.source_kinds import KINDS, address
from app.services.today_service import Fetch, SourceError, get_json, parse, plan_sources, workouts_cache

logger = logging.getLogger(__name__)

KIND = "rennma"
# Years of workouts take longer than a day, and nothing else waits for them
TIMEOUT_SECONDS = 8.0
# Some 100 bytes each
MAX_BYTES = 2 * 1024 * 1024


def _of(base: TodaySource, **update: object) -> WorkoutsSource:
    known = {name: getattr(base, name) for name in ("id", "name", "open_url", "key_holder", "status", "reason")}
    return WorkoutsSource(**{**known, "path": KINDS[KIND].entries["activity"], **update})


def _items(data: object) -> list[WorkoutItem]:
    sports = get_args(SportLiteral)
    items = [
        WorkoutItem(**{**workout.model_dump(), "sport": workout.sport if workout.sport in sports else "other"})
        for workout in parse(RennmaWorkoutsIn, data).workouts
    ]
    # Two of one day stay as they came: rennma knows which was first
    return sorted(items, key=lambda item: item.date)


async def _read(client: httpx.AsyncClient, fetch: Fetch, locale: str | None) -> WorkoutsSource:
    try:
        data = await asyncio.wait_for(get_json(client, fetch, locale, MAX_BYTES), TIMEOUT_SECONDS)
        return _of(fetch.base, workouts=_items(data))
    except TimeoutError:
        reason: ReasonLiteral = "timeout"
    except SourceError as exc:
        reason = "too_old" if exc.no_address else exc.reason
    logger.info("%s, all workouts: %s", fetch.base.name, reason)
    needs = KINDS[KIND].workouts_from if reason == "too_old" else None
    return _of(fetch.base, status="error", reason=reason, needs_version=needs)


async def workouts(
    db: Session,
    user: User,
    locale: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    refresh: bool = False,
) -> WorkoutsRead:
    plan = plan_sources(db, user, lambda kind, group: address(kind, group, "workouts"))
    found = [item for item in plan if (item if isinstance(item, TodaySource) else item.base).kind == KIND]
    if not found:
        return WorkoutsRead(source=None)
    # A household has one of them; with two the one this person has a key for
    item = next((item for item in found if isinstance(item, Fetch)), found[0])
    if not isinstance(item, Fetch):
        return WorkoutsRead(source=_of(item))
    key = (user.id, item.base.id)
    cached = workouts_cache.get(key)
    if cached is not None and not (refresh and cached.status == "error"):
        return WorkoutsRead(source=cached.model_copy(update={"open_url": item.base.open_url}))
    age = workouts_cache.age
    async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, follow_redirects=False, transport=transport) as client:
        result = await _read(client, item, locale)
    workouts_cache.put(key, result, ok=result.status == "ok", age=age)
    return WorkoutsRead(source=result)
