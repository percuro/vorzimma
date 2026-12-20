"""Today from all apps: read in parallel, each with a time limit, kept for a minute.

An app that is slow, down or answers something unexpected shows as an error on its own card;
the others are not held up. What an app sends is checked against a small schema and only the
fields the overview shows are passed on. Keys go only to the app they belong to: redirects are
not followed, and no error text from an app or from httpx reaches the browser.
"""

import asyncio
import json
import logging
import threading
import time
from dataclasses import dataclass
from datetime import date

import httpx
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import __version__
from app.config import APP_NAME
from app.models.source import Source, SourceKey
from app.models.user import User
from app.schemas.today import (
    MAX_ITEMS,
    Balance,
    CarToday,
    ChoreItem,
    ChoresToday,
    ExpiringItem,
    FahrmaTodayIn,
    HabitItem,
    HabitsToday,
    KitchenToday,
    KochmaTodayIn,
    MachmaTodayIn,
    MealItem,
    PomaleTodayIn,
    ReasonLiteral,
    ReservationItem,
    TodayRead,
    TodaySource,
    TripItem,
)
from app.services import secret_box
from app.services.source_kinds import KINDS, entry_path, open_url, today_path

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 3.0
# An answer is kept this long; an error a shorter time, so a fixed app shows up again soon
CACHE_SECONDS = 60.0
ERROR_CACHE_SECONDS = 15.0
# A day's summary is a few kilobytes; anything far beyond is not what we asked for
MAX_RESPONSE_BYTES = 512 * 1024


class SourceError(Exception):
    def __init__(self, reason: ReasonLiteral):
        super().__init__(reason)
        self.reason = reason


# --- Cache ------------------------------------------------------------------------------------


class _Cache:
    """(user, source) → (expires, entry). One process per instance (SQLite), so memory is enough."""

    def __init__(self) -> None:
        self._entries: dict[tuple[int, int], tuple[float, TodaySource]] = {}
        self._lock = threading.Lock()

    def get(self, key: tuple[int, int]) -> TodaySource | None:
        with self._lock:
            found = self._entries.get(key)
            if found is None:
                return None
            if found[0] <= time.monotonic():
                del self._entries[key]
                return None
            return found[1]

    def put(self, key: tuple[int, int], entry: TodaySource) -> None:
        seconds = CACHE_SECONDS if entry.status == "ok" else ERROR_CACHE_SECONDS
        with self._lock:
            self._entries[key] = (time.monotonic() + seconds, entry)

    def forget(self, *, source_id: int | None = None, user_id: int | None = None) -> None:
        with self._lock:
            for key in list(self._entries):
                if (source_id is None or key[1] == source_id) and (user_id is None or key[0] == user_id):
                    del self._entries[key]


_cache = _Cache()


def forget(*, source_id: int | None = None, user_id: int | None = None) -> None:
    """Drop what was read, e.g. after a key or an address changed (no arguments: everything)."""
    _cache.forget(source_id=source_id, user_id=user_id)


# --- Plan: what to read, decided with the database (sync) --------------------------------------


@dataclass(frozen=True)
class _Fetch:
    base: TodaySource
    url: str
    key: str
    # The household's number in the app, for the pages of single entries
    group_id: int | None


def _base(source: Source, user: User, status: str, reason: ReasonLiteral | None = None) -> TodaySource:
    return TodaySource(
        id=source.id,
        kind=source.kind,
        name=source.name,
        public_url=source.public_url,
        open_url=open_url(source, user),
        key_holder=KINDS[source.kind].key_holder,
        status=status,
        reason=reason,
    )


def _plan(db: Session, user: User) -> list[TodaySource | _Fetch]:
    sources = db.scalars(select(Source).where(Source.enabled.is_(True)).order_by(Source.position, Source.id)).all()
    own = {row.source_id: row for row in db.scalars(select(SourceKey).where(SourceKey.user_id == user.id))}
    plan: list[TodaySource | _Fetch] = []
    for source in sources:
        kind = KINDS[source.kind]
        if not kind.has_data:
            plan.append(_base(source, user, "unconfigured", "no_data"))
            continue
        if kind.needs_group and source.group_id is None:
            plan.append(_base(source, user, "unconfigured", "no_group"))
            continue
        if kind.key_holder == "person":
            sealed = own[source.id].secret if source.id in own else None
            missing: ReasonLiteral = "no_key"
        else:
            sealed = source.household_key
            missing = "no_household_key"
        if sealed is None:
            plan.append(_base(source, user, "unconfigured", missing))
            continue
        key = secret_box.unseal(sealed)
        if key is None:
            plan.append(_base(source, user, "error", "key_unreadable"))
            continue
        url = (source.internal_url or source.public_url) + today_path(source.kind, source.group_id)
        plan.append(_Fetch(base=_base(source, user, "ok"), url=url, key=key, group_id=source.group_id))
    return plan


# --- Reading (async) ---------------------------------------------------------------------------


async def _get_json(client: httpx.AsyncClient, fetch: _Fetch, locale: str | None) -> object:
    headers = {
        "Authorization": f"Bearer {fetch.key}",
        "Accept": "application/json",
        "User-Agent": f"{APP_NAME}/{__version__}",
    }
    if locale:
        headers["Accept-Language"] = locale
    try:
        async with client.stream("GET", fetch.url, headers=headers) as response:
            if response.status_code in (401, 403):
                raise SourceError("unauthorized")
            if response.status_code >= 500:
                raise SourceError("unreachable")
            if response.status_code != 200:
                raise SourceError("invalid")
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_RESPONSE_BYTES:
                    raise SourceError("invalid")
    except httpx.TimeoutException as exc:
        raise SourceError("timeout") from exc
    except httpx.HTTPError as exc:
        raise SourceError("unreachable") from exc
    try:
        return json.loads(body)
    except ValueError as exc:
        raise SourceError("invalid") from exc


def _parse(model: type[BaseModel], data: object) -> BaseModel:
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise SourceError("invalid") from exc


def habits_of(data: object, group_id: int | None = None) -> HabitsToday:
    today = _parse(PomaleTodayIn, data)
    return HabitsToday(
        due=today.due,
        done=today.done,
        open=[HabitItem(name=habit.name, progress=habit.progress) for habit in today.open[:MAX_ITEMS]],
        open_count=len(today.open),
        message=today.message,
    )


def kitchen_of(data: object, group_id: int | None = None) -> KitchenToday:
    today = _parse(KochmaTodayIn, data)
    # What runs out today or tomorrow, the earliest first
    expiring = sorted(today.expiring, key=lambda item: item.best_before)
    return KitchenToday(
        meals=[
            MealItem(
                slot=meal.slot,
                title=meal.title,
                kind=meal.kind,
                done=meal.done,
                path=entry_path("kochma", group_id, "recipe", meal.recipe_id),
            )
            for meal in today.meals
        ],
        shopping=[item.text for item in today.shopping[:MAX_ITEMS]],
        shopping_count=len(today.shopping),
        shopping_path=entry_path("kochma", group_id, "shopping"),
        expiring=[
            ExpiringItem(name=item.name, best_before=item.best_before, leftovers=item.leftovers)
            for item in expiring[:MAX_ITEMS]
        ],
        expiring_count=len(expiring),
    )


def chores_of(data: object, group_id: int | None = None) -> ChoresToday:
    today = _parse(MachmaTodayIn, data)
    return ChoresToday(
        due=[
            ChoreItem(
                title=task.title,
                list=task.list,
                overdue_days=task.overdue_days,
                turn_name=task.turn_name,
                path=entry_path("machma", group_id, "task", task.id),
            )
            for task in today.due[:MAX_ITEMS]
        ],
        due_count=len(today.due) + today.more,
        overdue_count=sum(1 for task in today.due if task.overdue_days > 0),
        done=today.done,
    )


def car_of(data: object, group_id: int | None = None) -> CarToday:
    today = _parse(FahrmaTodayIn, data)
    return CarToday(
        reservations=[
            ReservationItem(
                car=r.car,
                starts_at=r.starts_at,
                ends_at=r.ends_at,
                name=r.name,
                mine=r.mine,
                path=entry_path("fahrma", group_id, "reservation", r.id),
            )
            for r in today.reservations[:MAX_ITEMS]
        ],
        reservations_count=len(today.reservations),
        open_trips=[
            TripItem(
                car=t.car,
                date=t.date,
                start_km=t.start_km,
                name=t.name,
                mine=t.mine,
                path=entry_path("fahrma", group_id, "trip", t.id),
            )
            for t in today.open_trips[:MAX_ITEMS]
        ],
        balance=Balance(cents=today.balance.cents, currency=today.balance.currency) if today.balance else None,
    )


# What each app's answer becomes on its card
_READERS = {
    "pomale": lambda data, group_id: {"habits": habits_of(data, group_id)},
    "kochma": lambda data, group_id: {"kitchen": kitchen_of(data, group_id)},
    "machma": lambda data, group_id: {"chores": chores_of(data, group_id)},
    "fahrma": lambda data, group_id: {"car": car_of(data, group_id)},
}


async def _read(client: httpx.AsyncClient, fetch: _Fetch, locale: str | None) -> TodaySource:
    try:
        data = await asyncio.wait_for(_get_json(client, fetch, locale), TIMEOUT_SECONDS)
        return fetch.base.model_copy(update=_READERS[fetch.base.kind](data, fetch.group_id))
    except TimeoutError:
        reason: ReasonLiteral = "timeout"
    except SourceError as exc:
        reason = exc.reason
    except Exception:
        # Never let one app take the page down; the log says which one
        logger.exception("Reading %s failed", fetch.base.name)
        reason = "invalid"
    logger.info("%s: %s", fetch.base.name, reason)
    return fetch.base.model_copy(update={"status": "error", "reason": reason})


async def today(
    db: Session,
    user: User,
    day: date,
    locale: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    refresh: bool = False,
) -> TodayRead:
    """`locale`: the language the apps answer in (pomale's sentence), the account's or the browser's."""
    plan = _plan(db, user)
    entries: list[TodaySource | None] = []
    pending: list[tuple[int, _Fetch]] = []
    for item in plan:
        if isinstance(item, TodaySource):
            entries.append(item)
            continue
        cached = _cache.get((user.id, item.base.id))
        if refresh and cached is not None and cached.status == "error":
            cached = None
        if cached is not None:
            # The way the card opens the app follows the account now (linked to the provider or not)
            cached = cached.model_copy(update={"open_url": item.base.open_url})
        entries.append(cached)
        if cached is None:
            pending.append((len(entries) - 1, item))
    if pending:
        timeout = httpx.Timeout(TIMEOUT_SECONDS)
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport) as client:
            results = await asyncio.gather(*(_read(client, fetch, locale) for _, fetch in pending))
        for (index, _fetch), result in zip(pending, results, strict=True):
            _cache.put((user.id, result.id), result)
            entries[index] = result
    return TodayRead(date=day, sources=[entry for entry in entries if entry is not None])
