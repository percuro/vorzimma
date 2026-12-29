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
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal, get_args

import httpx
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import __version__
from app.config import APP_NAME, get_default_timezone
from app.models.source import Source, SourceKey
from app.models.user import User
from app.schemas.days import DaysSource
from app.schemas.today import (
    MAX_ITEMS,
    MAX_TICKS,
    AdviceLiteral,
    Balance,
    CalendarToday,
    CarToday,
    Challenge,
    ChoreItem,
    ChoresToday,
    DayCount,
    DueItem,
    ExpiringItem,
    FahrmaTodayIn,
    Goal,
    HabitItem,
    HabitsToday,
    KitchenToday,
    KochmaTodayIn,
    LeistmaTodayIn,
    MachmaTodayIn,
    MealItem,
    MoneyFree,
    MoneyToday,
    OpenAmount,
    Person,
    PomaleHabitDayIn,
    PomaleHabitIn,
    PomaleHabitsIn,
    PomaleTodayIn,
    ReasonLiteral,
    RennmaBalanceIn,
    RennmaTodayIn,
    ReservationItem,
    SessionItem,
    SessionLiteral,
    SharedToday,
    ShoppingItem,
    SportLiteral,
    TeilmaBalanceIn,
    TodayRead,
    TodaySource,
    TomorrowOfSource,
    TrainingAdvice,
    TrainingBalance,
    TrainingDay,
    TrainingToday,
    TripItem,
    WeekCount,
)
from app.schemas.workouts import WorkoutsSource
from app.services import calendar_feed, secret_box
from app.services.source_access import Access, access_of
from app.services.source_kinds import KINDS, entry_path, open_url, today_path

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 3.0
# An answer is kept this long; an error a shorter time, so a fixed app shows up again soon
CACHE_SECONDS = 60.0
ERROR_CACHE_SECONDS = 15.0
# A day's summary is a few kilobytes; anything far beyond is not what we asked for
MAX_RESPONSE_BYTES = 512 * 1024
# Two days of one calendar; the rest is counted
MAX_CALENDAR_EVENTS = 20


class SourceError(Exception):
    """`no_address`: the app answers, but does not have the address asked for."""

    def __init__(self, reason: ReasonLiteral | Literal["no_address"]):
        super().__init__(reason)
        # Every app has a day: without that address it is not the app
        self.reason: ReasonLiteral = "invalid" if reason == "no_address" else reason
        self.no_address = reason == "no_address"


# --- Cache ------------------------------------------------------------------------------------


class Cache[Entry]:
    """(user, source, …) → (expires, entry). One process per instance (SQLite), so memory is enough."""

    def __init__(self) -> None:
        self._entries: dict[tuple, tuple[float, Entry]] = {}
        self._lock = threading.Lock()
        # Goes up whenever something is dropped: an answer that was asked for before that is old
        self.age = 0

    def get(self, key: tuple) -> Entry | None:
        with self._lock:
            found = self._entries.get(key)
            if found is None:
                return None
            if found[0] <= time.monotonic():
                del self._entries[key]
                return None
            return found[1]

    def put(self, key: tuple, entry: Entry, ok: bool, age: int | None = None) -> None:
        """`age`: this cache's age when the question was asked. Something ticked off meanwhile would
        otherwise come back as open for a minute."""
        seconds = CACHE_SECONDS if ok else ERROR_CACHE_SECONDS
        with self._lock:
            if age is not None and age != self.age:
                return
            if len(self._entries) >= 500:
                # Days that were looked at once and never again
                now = time.monotonic()
                self._entries = {key: found for key, found in self._entries.items() if found[0] > now}
            self._entries[key] = (time.monotonic() + seconds, entry)

    def forget(self, *, source_id: int | None = None, user_id: int | None = None) -> None:
        with self._lock:
            self.age += 1
            for key in list(self._entries):
                if (source_id is None or key[1] == source_id) and (user_id is None or key[0] == user_id):
                    del self._entries[key]


_cache: Cache[TodaySource] = Cache()
# (user, source, day) → what the app says about that day, in a list; an empty list: it could not say
_tomorrow_cache: Cache[list[TomorrowOfSource]] = Cache()
# (user, source, first day, last day) → several days (days_service.py)
days_cache: Cache[DaysSource] = Cache()
# (user, source) → all their workouts (workouts_service.py)
workouts_cache: Cache[WorkoutsSource] = Cache()


def forget(*, source_id: int | None = None, user_id: int | None = None) -> None:
    """Drop what was read, e.g. after a key or an address changed (no arguments: everything)."""
    _cache.forget(source_id=source_id, user_id=user_id)
    _tomorrow_cache.forget(source_id=source_id, user_id=user_id)
    days_cache.forget(source_id=source_id, user_id=user_id)
    workouts_cache.forget(source_id=source_id, user_id=user_id)
    if user_id is None:
        calendar_feed.forget(source_id)


# --- Plan: what to read, decided with the database (sync) --------------------------------------


@dataclass(frozen=True)
class Fetch:
    base: TodaySource
    url: str
    key: str
    # The household's number in the app, for the pages of single entries and what is changed there
    group_id: int | None


@dataclass(frozen=True)
class Feed:
    """A calendar: its address takes the place of the key (calendar_feed.py keeps what was read)."""

    base: TodaySource
    address: str


def _base(source: Source, user: User, access: Access, status: str, reason: ReasonLiteral | None = None) -> TodaySource:
    return TodaySource(
        id=source.id,
        kind=source.kind,
        name=source.name,
        public_url=source.public_url,
        open_url=open_url(source, user, access.group_id),
        key_holder=access.holder,
        scopes=access.scopes,
        status=status,
        reason=reason,
    )


def plan_sources(
    db: Session, user: User, path: Callable[[str, int | None], str] = today_path
) -> list[TodaySource | Fetch | Feed]:
    """What to ask, and what is missing to do so. `path`: which address of an app."""
    sources = db.scalars(select(Source).where(Source.enabled.is_(True)).order_by(Source.position, Source.id)).all()
    own = {row.source_id: row for row in db.scalars(select(SourceKey).where(SourceKey.user_id == user.id))}
    plan: list[TodaySource | Fetch | Feed] = []
    for source in sources:
        kind = KINDS[source.kind]
        access = access_of(source, own.get(source.id))
        if not kind.has_data:
            plan.append(_base(source, user, access, "unconfigured", "no_data"))
            continue
        if kind.needs_group and access.group_id is None:
            plan.append(_base(source, user, access, "unconfigured", "no_group"))
            continue
        if access.sealed is None:
            missing: ReasonLiteral = "no_key" if kind.key_holder == "person" else "no_household_key"
            plan.append(_base(source, user, access, "unconfigured", missing))
            continue
        key = secret_box.unseal(access.sealed)
        if key is None:
            plan.append(_base(source, user, access, "error", "key_unreadable"))
            continue
        if kind.feed:
            plan.append(Feed(base=_base(source, user, access, "ok"), address=key))
            continue
        url = (source.internal_url or source.public_url) + path(source.kind, access.group_id)
        plan.append(Fetch(base=_base(source, user, access, "ok"), url=url, key=key, group_id=access.group_id))
    return plan


# --- Reading (async) ---------------------------------------------------------------------------


async def read_body(response: httpx.Response, limit: int = MAX_RESPONSE_BYTES) -> bytes:
    body = bytearray()
    async for chunk in response.aiter_bytes():
        body.extend(chunk)
        if len(body) > limit:
            raise SourceError("invalid")
    return bytes(body)


async def _has_code(response: httpx.Response) -> bool:
    """A 404 the app gives itself carries a code (the household does not exist); one for an address it
    does not have, as an older version answers, is the web server's own and has none."""
    try:
        answer = json.loads(await read_body(response))
        return isinstance(answer["detail"], dict) and "code" in answer["detail"]
    except (ValueError, KeyError, TypeError):
        return False


async def get_json(
    client: httpx.AsyncClient, fetch: Fetch, locale: str | None, limit: int = MAX_RESPONSE_BYTES
) -> object:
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
            if response.status_code == 404 and not await _has_code(response):
                raise SourceError("no_address")
            if response.status_code >= 500:
                raise SourceError("unreachable")
            if response.status_code != 200:
                raise SourceError("invalid")
            body = await read_body(response, limit)
    except httpx.TimeoutException as exc:
        raise SourceError("timeout") from exc
    except httpx.HTTPError as exc:
        raise SourceError("unreachable") from exc
    try:
        return json.loads(body)
    except ValueError as exc:
        raise SourceError("invalid") from exc


def parse(model: type[BaseModel], data: object) -> BaseModel:
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise SourceError("invalid") from exc


# States of a habit's day in pomale that count as due, and how much of the day is done
HABIT_DUE = {"open", "partial", "done"}


def _amount(goal_type: str | None, value: int | None, target: int | None, unit: str | None) -> dict:
    """What a habit with an amount carries. A weekly goal has a target as well, but that is the week's."""
    if goal_type != "quantity" or not target:
        return {}
    return {"value": value or 0, "target": target, "unit": unit}


def _share(day: PomaleHabitDayIn) -> float | None:
    if day.state in ("done", "extra_done"):
        return 1
    if day.state == "partial" and day.target:
        return round(min((day.value or 0) / day.target, 1), 3)
    return 0 if day.state in ("open", "partial") else None


def _limits(today: PomaleTodayIn, week: PomaleHabitsIn | None) -> list[HabitItem]:
    """What is to stay below an amount today. pomale leaves it out of what is open."""
    return [
        HabitItem(
            id=habit.id,
            name=habit.name,
            progress=None,
            done=day.state == "done",
            value=day.value or 0,
            target=day.target or 0,
            unit=habit.unit,
            at_most=True,
        )
        for habit in (week.habits if week else [])
        for day in habit.days
        if not habit.archived and day.at_most and day.date == today.date and day.state in HABIT_DUE
    ][:MAX_TICKS]


def _habit_items(today: PomaleTodayIn, week: PomaleHabitsIn | None) -> list[HabitItem]:
    still_open = {habit.id: habit for habit in today.open}
    items = []
    for habit in week.habits if week else []:
        days = sorted((day for day in habit.days if day.date <= today.date), key=lambda day: day.date)[-7:]
        if habit.archived or not days or days[-1].date != today.date or days[-1].state not in HABIT_DUE:
            continue
        now = days[-1]
        if now.at_most:
            continue
        items.append(
            HabitItem(
                id=habit.id,
                name=habit.name,
                # pomale's own words, which it only has for the open ones
                progress=still_open[habit.id].progress if habit.id in still_open else None,
                week=_week(still_open.get(habit.id)),
                done=now.state == "done",
                **_amount(habit.goal_type, now.value, now.target, habit.unit),
                days=[_share(day) for day in days],
            )
        )
    # Two answers of two moments, or no second one: the open ones of the first are always right
    if sum(not item.done for item in items) == len(today.open):
        return items[:MAX_TICKS]
    return [_open_habit(habit) for habit in today.open[:MAX_TICKS]]


def _week(habit: PomaleHabitIn | None) -> WeekCount | None:
    """A weekly goal as numbers: pomale's sentence is in the language of the account over there."""
    if habit is None or habit.goal_type != "weekly_count" or habit.week is None:
        return None
    return WeekCount(done=habit.week.done, total=habit.week.target)


def _open_habit(habit: PomaleHabitIn) -> HabitItem:
    amount = _amount(habit.goal_type, habit.value, habit.target, habit.unit)
    return HabitItem(id=habit.id, name=habit.name, progress=habit.progress, week=_week(habit), **amount)


def habits_of(data: object, group_id: int | None = None, week: PomaleHabitsIn | None = None) -> HabitsToday:
    today = parse(PomaleTodayIn, data)
    return HabitsToday(
        date=today.date,
        due=today.due,
        done=today.done,
        items=_habit_items(today, week),
        limits=_limits(today, week),
        open=[_open_habit(habit) for habit in today.open[:MAX_ITEMS]],
        open_count=len(today.open),
        message=today.message,
        # Only whole weeks of seven days ending today are drawn; anything else is no chart
        last_days=[DayCount(date=day.date, due=day.due, done=min(day.done, day.due)) for day in today.last_days or []][
            -7:
        ],
    )


DAYTIMES = ("morning", "midday", "evening")


def _meals(today: KochmaTodayIn, group_id: int | None) -> list[MealItem]:
    return [
        MealItem(
            slot=meal.slot,
            title=meal.title,
            kind=meal.kind,
            done=meal.done,
            path=entry_path("kochma", group_id, "recipe", meal.recipe_id),
            daytime=meal.daytime if meal.daytime in DAYTIMES else None,
        )
        for meal in today.meals
    ]


def _chores(today: MachmaTodayIn, group_id: int | None) -> list[ChoreItem]:
    """Everything machma sent (at most 20). `mine` is about whose key asked: see _whose."""
    return [
        ChoreItem(
            title=task.title,
            list=task.list,
            overdue_days=task.overdue_days,
            turn_name=task.turn_name,
            mine=task.mine,
            id=task.id,
            due_on=task.due_on,
            path=entry_path("machma", group_id, "task", task.id),
        )
        for task in today.due
    ]


def kitchen_of(data: object, group_id: int | None = None) -> KitchenToday:
    today = parse(KochmaTodayIn, data)
    # What runs out today or tomorrow, the earliest first
    expiring = sorted(today.expiring, key=lambda item: item.best_before)
    return KitchenToday(
        meals=_meals(today, group_id),
        shopping=[ShoppingItem(id=item.id, text=item.text) for item in today.shopping[:MAX_TICKS]],
        shopping_count=len(today.shopping),
        shopping_path=entry_path("kochma", group_id, "shopping"),
        expiring=[
            ExpiringItem(name=item.name, best_before=item.best_before, leftovers=item.leftovers)
            for item in expiring[:MAX_ITEMS]
        ],
        expiring_count=len(expiring),
    )


def chores_of(data: object, group_id: int | None = None) -> ChoresToday:
    today = parse(MachmaTodayIn, data)
    return ChoresToday(
        due=_chores(today, group_id),
        due_count=len(today.due) + today.more,
        overdue_count=sum(1 for task in today.due if task.overdue_days > 0),
        done=today.done,
        week=WeekCount(done=today.week.done, total=max(today.week.total, today.week.done)) if today.week else None,
        people=[Person(id=person.id, name=person.name) for person in today.people] if today.people else None,
    )


def sport_of(sport: str) -> str:
    return sport if sport in get_args(SportLiteral) else "other"


def kind_of(kind: str | None) -> str | None:
    return kind if kind in get_args(SessionLiteral) else None


def _balance(balance: RennmaBalanceIn) -> TrainingBalance:
    """What is not known here is left out, like everywhere: the rest still stands."""
    advice = balance.advice
    return TrainingBalance(
        asks_feeling=balance.asks_feeling,
        advice=TrainingAdvice(
            level=advice.level,
            sport=sport_of(advice.sport) if advice.sport else None,
            minutes_from=advice.minutes_from,
            minutes_to=advice.minutes_to,
        )
        if advice and advice.level in get_args(AdviceLiteral)
        else None,
        session=balance.session if balance.session in ("easier", "rest") else None,
        challenge=Challenge(text=balance.challenge.text, done=balance.challenge.done) if balance.challenge else None,
    )


def training_of(data: object, group_id: int | None = None) -> TrainingToday:
    today = parse(RennmaTodayIn, data)
    planned = [
        SessionItem(
            sport=sport_of(session.sport),
            kind=kind_of(session.kind),
            minutes=session.minutes,
            done=False,
            path=entry_path("rennma", None, "plan"),
        )
        for session in today.planned
        # One that was done stands among the activities
        if not session.done
    ]
    done = [
        SessionItem(
            sport=sport_of(activity.sport),
            minutes=activity.minutes,
            meters=activity.meters,
            done=True,
            path=entry_path("rennma", None, "activity", activity.id),
        )
        for activity in today.done
    ]
    balance = _balance(today.balance) if today.balance else None
    level = today.readiness.level if today.readiness else None
    # The own impression comes first: until it is given, the measured one is not shown here either
    if balance and balance.asks_feeling:
        level = None
    return TrainingToday(
        sessions=[*planned, *done][:MAX_ITEMS],
        minutes_done=today.week.minutes_done,
        minutes_planned=today.week.minutes_planned,
        last_days=[TrainingDay(date=day.date, minutes=day.minutes) for day in today.last_days]
        if len(today.last_days) == 28
        else [],
        goal=Goal(name=today.goal.name, days_left=today.goal.days_left) if today.goal else None,
        readiness=level if level in ("good", "easy", "rest") else None,
        balance=balance,
    )


def money_of(data: object, group_id: int | None = None) -> MoneyToday:
    today = parse(LeistmaTodayIn, data)
    return MoneyToday(
        free=MoneyFree(**today.free.model_dump()) if today.free else None,
        due=[
            DueItem(
                name=item.name,
                day=item.day,
                cents=-item.cents,
                path=entry_path("leistma", None, "contract", item.contract_id),
            )
            for item in today.due
            # An income is nothing that is due
            if item.cents < 0
        ],
    )


def shared_of(data: object, group_id: int | None = None) -> SharedToday:
    balance = parse(TeilmaBalanceIn, data)
    # Euros first, as the other amounts of the day; how much the rest is worth is not known here
    totals = sorted(balance.totals, key=lambda total: total.currency != "EUR")
    return SharedToday(
        open=[
            OpenAmount(cents=cents, currency=total.currency, to_me=to_me)
            for total in totals
            for cents, to_me in sorted(((total.owed_to_me_cents, True), (total.i_owe_cents, False)), reverse=True)
            if cents > 0
        ]
    )


def car_of(data: object, group_id: int | None = None) -> CarToday:
    today = parse(FahrmaTodayIn, data)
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


# What each app's answer becomes on its card (pomale's two: _read)
_READERS = {
    "kochma": lambda data, group_id: {"kitchen": kitchen_of(data, group_id)},
    "machma": lambda data, group_id: {"chores": chores_of(data, group_id)},
    "fahrma": lambda data, group_id: {"car": car_of(data, group_id)},
    "rennma": lambda data, group_id: {"training": training_of(data, group_id)},
    "leistma": lambda data, group_id: {"money": money_of(data, group_id)},
    "teilma": lambda data, group_id: {"shared": shared_of(data, group_id)},
}


def _kitchen_tomorrow(data: object, group_id: int | None, day: date) -> TomorrowOfSource | None:
    answer = parse(KochmaTodayIn, data)
    # A kochma before 1.4.0 does not know ?date= and answers for today
    return TomorrowOfSource(meals=_meals(answer, group_id)) if answer.day == day else None


def _chores_tomorrow(data: object, group_id: int | None, day: date) -> TomorrowOfSource | None:
    answer = parse(MachmaTodayIn, data)
    if answer.date != day:
        return None
    return TomorrowOfSource(chores=_chores(answer, group_id), chores_count=len(answer.due) + answer.more)


_TOMORROW_READERS = {"kochma": _kitchen_tomorrow, "machma": _chores_tomorrow}


def _whose(fetch: Fetch, chores: list[ChoreItem]) -> None:
    """The household's key belongs to one of them: what is theirs is not what is the asking person's.
    What is another person's turn stands folded on the page, so it takes no room from the own tasks:
    the first eight stay of each."""
    if fetch.base.key_holder != "person":
        for task in chores:
            task.mine = None
    others = [task for task in chores if task.mine is False and task.turn_name]
    own = [task for task in chores if task not in others]
    kept = {id(task) for task in own[:MAX_ITEMS] + others[:MAX_ITEMS]}
    chores[:] = [task for task in chores if id(task) in kept]


async def _read_tomorrow(
    client: httpx.AsyncClient, fetch: Fetch, day: date, locale: str | None
) -> TomorrowOfSource | None:
    """What the app says about tomorrow, or None: the pane "Tomorrow" then leaves the app out. Why
    an app does not answer stands on its pane for today."""
    asked = Fetch(base=fetch.base, url=f"{fetch.url}?date={day.isoformat()}", key=fetch.key, group_id=fetch.group_id)
    try:
        data = await asyncio.wait_for(get_json(client, asked, locale), TIMEOUT_SECONDS)
        found = _TOMORROW_READERS[fetch.base.kind](data, fetch.group_id, day)
        _whose(fetch, (found and found.chores) or [])
        return found
    except (TimeoutError, SourceError):
        return None
    except Exception:
        logger.exception("Reading tomorrow from %s failed", fetch.base.name)
        return None


async def _read_habits(client: httpx.AsyncClient, fetch: Fetch, day: date, locale: str | None) -> PomaleHabitsIn | None:
    """Every habit with its last days. pomale's /today names only the open ones, and what is done
    should stay on the page, also to take it back. None: it could not say; then only the open ones."""
    # One day more: pomale's day can end after midnight
    span = f"?from={(day - timedelta(days=7)).isoformat()}&to={day.isoformat()}"
    asked = Fetch(base=fetch.base, url=fetch.url.removesuffix("today") + "days" + span, key=fetch.key, group_id=None)
    try:
        return parse(PomaleHabitsIn, await asyncio.wait_for(get_json(client, asked, locale), TIMEOUT_SECONDS))
    except (TimeoutError, SourceError) as exc:
        logger.info("%s: no days of the habits (%s)", fetch.base.name, exc)
        return None


async def _read(client: httpx.AsyncClient, fetch: Fetch, day: date, locale: str | None) -> TodaySource:
    try:
        asked = asyncio.wait_for(get_json(client, fetch, locale), TIMEOUT_SECONDS)
        if fetch.base.kind == "pomale":
            data, week = await asyncio.gather(asked, _read_habits(client, fetch, day, locale))
            return fetch.base.model_copy(update={"habits": habits_of(data, week=week)})
        said = _READERS[fetch.base.kind](await asked, fetch.group_id)
        if "chores" in said:
            _whose(fetch, said["chores"].due)
        return fetch.base.model_copy(update=said)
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


async def _read_calendar(client: httpx.AsyncClient, feed: Feed, day: date, refresh: bool) -> TodaySource:
    try:
        events = await calendar_feed.read(
            client, feed.base.id, feed.address, day, day + timedelta(days=1), get_default_timezone(), refresh=refresh
        )
    except calendar_feed.FeedError as exc:
        return feed.base.model_copy(update={"status": "error", "reason": exc.reason})
    found = CalendarToday(events=events[:MAX_CALENDAR_EVENTS], events_count=len(events))
    return feed.base.model_copy(update={"calendar": found})


async def today(
    db: Session,
    user: User,
    day: date,
    locale: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    refresh: bool = False,
    with_tomorrow: bool = False,
) -> TodayRead:
    """`locale`: the language the apps answer in (pomale's sentence), the account's or the browser's.
    `with_tomorrow`: also ask the apps that can say it about the day after (the evening)."""
    plan = plan_sources(db, user)
    tomorrow = day + timedelta(days=1) if with_tomorrow else None
    entries: list[TodaySource | None] = []
    pending: list[tuple[int, Fetch]] = []
    # Index of the entry → what the app says about tomorrow ([] = nothing), and what is still to ask
    later: dict[int, list[TomorrowOfSource]] = {}
    pending_later: list[tuple[int, Fetch]] = []
    feeds: list[tuple[int, Feed]] = []
    for item in plan:
        if isinstance(item, TodaySource):
            entries.append(item)
            continue
        if isinstance(item, Feed):
            feeds.append((len(entries), item))
            entries.append(None)
            continue
        cached = _cache.get((user.id, item.base.id))
        if refresh and cached is not None and cached.status == "error":
            cached = None
        if cached is not None:
            # The way the card opens the app follows the account now (linked to the provider or not)
            cached = cached.model_copy(update={"open_url": item.base.open_url})
        entries.append(cached)
        index = len(entries) - 1
        if cached is None:
            pending.append((index, item))
        if tomorrow is not None and KINDS[item.base.kind].tomorrow:
            known = _tomorrow_cache.get((user.id, item.base.id, tomorrow))
            # "Try again" asks about tomorrow again as well where that failed
            if refresh and known == []:
                known = None
            if known is None:
                pending_later.append((index, item))
            else:
                later[index] = known
    if pending or pending_later or feeds:
        timeout = httpx.Timeout(TIMEOUT_SECONDS)
        age = _cache.age
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport) as client:
            results, results_later, calendars = await asyncio.gather(
                asyncio.gather(*(_read(client, fetch, day, locale) for _, fetch in pending)),
                asyncio.gather(*(_read_tomorrow(client, fetch, tomorrow, locale) for _, fetch in pending_later)),
                asyncio.gather(*(_read_calendar(client, feed, day, refresh) for _, feed in feeds)),
            )
        for (index, _feed), result in zip(feeds, calendars, strict=True):
            entries[index] = result
        for (index, _fetch), result in zip(pending, results, strict=True):
            _cache.put((user.id, result.id), result, ok=result.status == "ok", age=age)
            entries[index] = result
        for (index, fetch), found in zip(pending_later, results_later, strict=True):
            later[index] = [found] if found is not None else []
            _tomorrow_cache.put((user.id, fetch.base.id, tomorrow), later[index], ok=found is not None)
    sources = []
    for index, entry in enumerate(entries):
        if entry is None:
            continue
        # Tomorrow only beside a day that could be read: why an app is silent stands there once
        if later.get(index) and entry.status == "ok":
            entry = entry.model_copy(update={"tomorrow": later[index][0]})
        sources.append(entry)
    return TodayRead(date=day, tomorrow=tomorrow, sources=sources)
