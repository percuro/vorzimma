"""Several days from all apps, for the week and the planner: read like today (today_service.py), each
app asked once for the whole range. An app that cannot answer for several days yet says `too_old`."""

import asyncio
import logging
from collections.abc import Collection
from datetime import date

import httpx
from fastapi import status
from sqlalchemy.orm import Session

from app.config import get_default_timezone
from app.errors import AppError
from app.models.user import User
from app.schemas.days import (
    DayMealItem,
    DaySession,
    DaysRead,
    DaysSource,
    DayTask,
    FahrmaDaysIn,
    KochmaDaysIn,
    MachmaDaysIn,
    PomaleDaysIn,
    RangeIn,
    RennmaDaysIn,
)
from app.schemas.today import DayCount, MealItem, ReasonLiteral, ReservationItem, SessionItem, TodaySource
from app.services import calendar_feed
from app.services.source_kinds import KINDS, days_path, entry_path
from app.services.today_service import (
    DAYTIMES,
    TIMEOUT_SECONDS,
    Feed,
    Fetch,
    SourceError,
    days_cache,
    get_json,
    kind_of,
    parse,
    plan_sources,
    sport_of,
)

logger = logging.getLogger(__name__)

# As many as the apps answer for at once: two months
MAX_DAYS = 62
# How far from today: enough for looking back a year and planning the next holidays
MAX_AWAY_DAYS = 800
# pomale answers with every day of every habit; beyond two weeks nobody reads that as a list
MAX_HABIT_DAYS = 14
# The states of a habit's day that count as due, as pomale counts its own days; days to come are
# "future", so this week counts up to today
HABIT_DUE = {"open", "partial", "done"}


def check_range(start: date, end: date, today: date) -> None:
    if not 0 <= (end - start).days < MAX_DAYS or max(abs((start - today).days), abs((end - today).days)) > (
        MAX_AWAY_DAYS
    ):
        raise AppError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "range_invalid",
            "The days asked for are too many, too far away or in the wrong order",
            max_days=MAX_DAYS,
        )


# --- What each app's answer becomes ---------------------------------------------------------------


def _meals(data: object, group_id: int | None) -> dict:
    answer = parse(KochmaDaysIn, data)
    return {
        "meals": [
            DayMealItem(
                day=meal.day,
                **MealItem(
                    slot=meal.slot,
                    title=meal.title,
                    kind=meal.kind,
                    done=meal.done,
                    path=entry_path("kochma", group_id, "recipe", meal.recipe_id),
                    daytime=meal.daytime if meal.daytime in DAYTIMES else None,
                ).model_dump(),
            )
            for meal in answer.meals
        ]
    }


def _tasks(data: object, group_id: int | None) -> dict:
    answer = parse(MachmaDaysIn, data)
    done = [
        DayTask(
            day=task.day,
            title=task.title,
            list=None,
            done=True,
            overdue_days=0,
            name=task.name,
            expected=False,
            path=entry_path("machma", group_id, "task", task.id),
        )
        for task in answer.done
    ]
    due = [
        DayTask(
            day=task.day,
            title=task.title,
            list=task.list,
            done=False,
            overdue_days=task.overdue_days,
            name=task.turn_name,
            expected=task.expected,
            path=entry_path("machma", group_id, "task", task.id),
        )
        for task in answer.due
    ]
    return {"tasks": done + due}


def _car(data: object, group_id: int | None) -> dict:
    answer = parse(FahrmaDaysIn, data)
    return {
        "reservations": [
            ReservationItem(
                car=r.car,
                starts_at=r.starts_at,
                ends_at=r.ends_at,
                name=r.name,
                mine=r.mine,
                path=entry_path("fahrma", group_id, "reservation", r.id),
            )
            for r in answer.reservations
        ],
        "trips": answer.trips,
    }


def _habits(data: object, group_id: int | None) -> dict:
    answer = parse(PomaleDaysIn, data)
    counts: dict[date, list[int]] = {}
    for habit in answer.habits:
        for day in habit.days:
            if day.state in HABIT_DUE and not day.at_most:
                count = counts.setdefault(day.date, [0, 0])
                count[0] += 1
                count[1] += day.state == "done"
    return {"habits": [DayCount(date=day, due=due, done=done) for day, (due, done) in sorted(counts.items())]}


def _sessions(data: object, group_id: int | None) -> dict:
    sessions = []
    for day in parse(RennmaDaysIn, data).days:
        for session in day.planned:
            if not session.done:
                item = SessionItem(
                    sport=sport_of(session.sport),
                    kind=kind_of(session.kind),
                    minutes=session.minutes,
                    done=False,
                    path=entry_path("rennma", None, "plan"),
                )
                sessions.append(DaySession(day=day.date, **item.model_dump()))
        for activity in day.done:
            item = SessionItem(
                sport=sport_of(activity.sport),
                minutes=activity.minutes,
                meters=activity.meters,
                done=True,
                path=entry_path("rennma", None, "activity", activity.id),
            )
            sessions.append(DaySession(day=day.date, **item.model_dump()))
    return {"sessions": sessions}


_READERS = {"kochma": _meals, "machma": _tasks, "fahrma": _car, "pomale": _habits, "rennma": _sessions}


# --- Reading --------------------------------------------------------------------------------------


def _of(base: TodaySource, **update: object) -> DaysSource:
    known = {name: getattr(base, name) for name in ("id", "kind", "name", "open_url", "key_holder", "status", "reason")}
    return DaysSource(**{**known, **update})


async def _read(client: httpx.AsyncClient, fetch: Fetch, start: date, end: date, locale: str | None) -> DaysSource:
    asked = Fetch(
        base=fetch.base,
        url=f"{fetch.url}?from={start.isoformat()}&to={end.isoformat()}",
        key=fetch.key,
        group_id=fetch.group_id,
    )
    try:
        data = await asyncio.wait_for(get_json(client, asked, locale), TIMEOUT_SECONDS)
        answered = parse(RangeIn, data)
        if (answered.start, answered.end) != (start, end):
            raise SourceError("invalid")
        return _of(fetch.base, **_READERS[fetch.base.kind](data, fetch.group_id))
    except TimeoutError:
        reason: ReasonLiteral = "timeout"
    except SourceError as exc:
        # It has no address for several days yet
        reason = "too_old" if exc.no_address else exc.reason
    except Exception:
        # Never let one app take the page down; the log says which one
        logger.exception("Reading several days from %s failed", fetch.base.name)
        reason = "invalid"
    logger.info("%s, several days: %s", fetch.base.name, reason)
    needs = KINDS[fetch.base.kind].days_from if reason == "too_old" else None
    return _of(fetch.base, status="error", reason=reason, needs_version=needs)


async def _read_calendar(client: httpx.AsyncClient, feed: Feed, start: date, end: date, refresh: bool) -> DaysSource:
    try:
        events = await calendar_feed.read(
            client, feed.base.id, feed.address, start, end, get_default_timezone(), refresh=refresh
        )
    except calendar_feed.FeedError as exc:
        return _of(feed.base, status="error", reason=exc.reason)
    return _of(feed.base, events=events)


async def days(
    db: Session,
    user: User,
    start: date,
    end: date,
    today: date,
    locale: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    refresh: bool = False,
    only: Collection[str] | None = None,
) -> DaysRead:
    """One entry per app and calendar, in the order of the overview. Habits only for up to two
    weeks: for longer the app is left out, as is an app that only speaks of today.

    `only`: ask no app of another kind (display_service.py)."""
    check_range(start, end, today)
    sources: list[DaysSource | None] = []
    pending: list[tuple[int, Fetch]] = []
    feeds: list[tuple[int, Feed]] = []
    for item in plan_sources(db, user, days_path):
        base = item if isinstance(item, TodaySource) else item.base
        if only is not None and base.kind not in only:
            continue
        if base.kind == "pomale" and (end - start).days >= MAX_HABIT_DAYS:
            continue
        if not (KINDS[base.kind].days_from or KINDS[base.kind].feed):
            # leistma and teilma: they speak of today only
            continue
        index = len(sources)
        if isinstance(item, TodaySource):
            sources.append(_of(item))
            continue
        if isinstance(item, Feed):
            feeds.append((index, item))
            sources.append(None)
            continue
        cached = days_cache.get((user.id, base.id, start, end))
        if cached is not None and not (refresh and cached.status == "error"):
            sources.append(cached.model_copy(update={"open_url": base.open_url}))
            continue
        pending.append((index, item))
        sources.append(None)
    if pending or feeds:
        timeout = httpx.Timeout(TIMEOUT_SECONDS)
        age = days_cache.age
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport) as client:
            results, calendars = await asyncio.gather(
                asyncio.gather(*(_read(client, fetch, start, end, locale) for _, fetch in pending)),
                asyncio.gather(*(_read_calendar(client, feed, start, end, refresh) for _, feed in feeds)),
            )
        for (index, _fetch), result in zip(pending, results, strict=True):
            days_cache.put((user.id, result.id, start, end), result, ok=result.status == "ok", age=age)
            sources[index] = result
        for (index, _feed), result in zip(feeds, calendars, strict=True):
            sources[index] = result
    return DaysRead(date=today, start=start, end=end, sources=[source for source in sources if source is not None])
