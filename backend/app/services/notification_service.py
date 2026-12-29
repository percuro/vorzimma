"""The message in the morning: once a day, one sentence on what the day holds.

Off until a person switches it on, on each device that should show it (PushSubscription). At the
hour they chose, on the clock of the instance, the server reads their day the way their own page
does, with their own keys, and names what is on: events and reservations by their time, the tasks,
the training, the meals. Never an amount of money: the text stands on a locked screen. What pomale
wants to say it says itself. A day with nothing on gets no message.

A loop in the app (app/web.py) calls ``run_due`` once a minute; ``users.morning_sent_on`` remembers
the day that was looked at, so a restart never repeats a message. One that missed its hour (a
restart) still goes out within WINDOW_HOURS. If an app does not answer, the round after asks again
for PATIENCE minutes; then the message goes out without it.
"""

import asyncio
import logging
from datetime import UTC, date, datetime, timedelta

import httpx
from fastapi import BackgroundTasks
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.config import get_default_timezone_name, get_push_settings, get_zone
from app.db.database import SessionLocal
from app.models.push import PushSubscription
from app.models.user import User, UserSession
from app.schemas.today import ChoreItem, SessionItem, TodayRead
from app.services import push, today_service
from app.services.mail_texts import pick_locale
from app.services.push import Message, Target

logger = logging.getLogger(__name__)

DEFAULT_HOUR = 7
# The message still goes out this many hours after its hour (after a restart), not later
WINDOW_HOURS = 3
# So many minutes after its hour it no longer waits for an app that does not answer
PATIENCE = 10
# At most this many names in one line; the app shows the rest
MAX_NAMES = 3

_WORDS = {
    "de": {
        "title": "Heute für dich",
        "and": "und",
        "more": "{} weitere",
        "event": "Termin",
        "task": "1 Aufgabe",
        "tasks": "{} Aufgaben",
        "overdue": "{} überfällig",
        "swim": "Schwimmen",
        "bike": "Rad",
        "run": "Laufen",
        "strength": "Kraft",
        "other": "Training",
        "morning": "Früh: {}",
        "midday": "Mittag: {}",
        "evening": "Abend: {}",
        "test": ("Mitteilungen funktionieren", "So sieht die Mitteilung auf diesem Gerät aus."),
    },
    "en": {
        "title": "Today for you",
        "and": "and",
        "more": "{} more",
        "event": "Event",
        "task": "1 task",
        "tasks": "{} tasks",
        "overdue": "{} overdue",
        "swim": "Swim",
        "bike": "Ride",
        "run": "Run",
        "strength": "Strength",
        "other": "Training",
        "morning": "Morning: {}",
        "midday": "Midday: {}",
        "evening": "Evening: {}",
        "test": ("Notifications work", "This is how the message looks on this device."),
    },
}


def naive_utc(now: datetime) -> datetime:
    return now.astimezone(UTC).replace(tzinfo=None) if now.tzinfo else now


# --- What the message says ----------------------------------------------------


def _names(names: list[str], words: dict) -> str:
    shown = names[:MAX_NAMES]
    if len(names) > len(shown):
        return f"{', '.join(shown)} {words['and']} {words['more'].format(len(names) - len(shown))}"
    if len(shown) == 1:
        return shown[0]
    return f"{', '.join(shown[:-1])} {words['and']} {shown[-1]}"


def _by_time(today: TodayRead, now: datetime, words: dict) -> list[str]:
    """Events, and the car where the person has reserved it: what is still on or to come."""
    found: list[tuple[datetime, str]] = []
    midnight = datetime.combine(today.date, datetime.min.time())
    for source in today.sources:
        for event in source.calendar.events if source.calendar else []:
            if not event.starts_on <= today.date <= event.ends_on or (event.ends_at and event.ends_at <= now):
                continue
            title = event.title or words["event"]
            if event.starts_at is None or event.starts_at < midnight:
                found.append((midnight, title))
            else:
                found.append((event.starts_at, f"{event.starts_at:%H:%M} {title}"))
        for reservation in source.car.reservations if source.car else []:
            starts_at, ends_at = reservation.starts_at.replace(tzinfo=None), reservation.ends_at.replace(tzinfo=None)
            if not reservation.mine or starts_at.date() > today.date or ends_at <= now:
                continue
            if starts_at < midnight:
                found.append((midnight, reservation.car))
            else:
                found.append((starts_at, f"{starts_at:%H:%M} {reservation.car}"))
    return [title for _when, title in sorted(found, key=lambda entry: entry[0])]


def _task(task: ChoreItem) -> str | None:
    """Not what is somebody else's turn. With the household's key machma cannot say who looks
    (today_service._whose): then the name stands beside the task."""
    if task.turn_name is None or task.mine:
        return task.title
    return None if task.mine is False else f"{task.title} ({task.turn_name})"


def _training(session: SessionItem, words: dict) -> str:
    return f"{words[session.sport]}, {session.minutes} min" if session.minutes else words[session.sport]


def text_of(today: TodayRead, now: datetime, locale: str) -> str | None:
    """A line each for what has a time, the tasks, the training and the meals; None: nothing is on.
    `now`: on the clock of the instance, without a zone."""
    words = _WORDS[locale]
    lines = []
    if timed := _by_time(today, now, words):
        lines.append(_names(timed, words))
    tasks = [task for source in today.sources if source.chores for task in source.chores.due if _task(task)]
    if tasks:
        count = words["task"] if len(tasks) == 1 else words["tasks"].format(len(tasks))
        overdue = sum(1 for task in tasks if task.overdue_days > 0)
        late = f" · {words['overdue'].format(overdue)}" if overdue else ""
        lines.append(f"{count}: {_names([_task(task) for task in tasks], words)}{late}")
    lines += [
        _training(session, words)
        for source in today.sources
        if source.training
        for session in source.training.sessions
        if not session.done
    ]
    lines += [
        words[meal.daytime].format(meal.title) if meal.daytime else meal.title
        for source in today.sources
        if source.kitchen
        for meal in source.kitchen.meals
        if meal.title and not meal.done
    ]
    return "\n".join(lines) or None


# --- Who gets it, and when ----------------------------------------------------


def _subscriptions(db: Session, now: datetime, user_id: int | None = None) -> dict[int, list[PushSubscription]]:
    """Devices whose login is still valid, by person."""
    query = (
        select(PushSubscription)
        .join(UserSession, UserSession.id == PushSubscription.session_id)
        .where(UserSession.expires_at > naive_utc(now))
        .order_by(PushSubscription.id)
    )
    if user_id is not None:
        query = query.where(PushSubscription.user_id == user_id)
    found: dict[int, list[PushSubscription]] = {}
    for row in db.scalars(query):
        found.setdefault(row.user_id, []).append(row)
    return found


def _window_day(local: datetime, hour: int) -> date | None:
    """The day whose message at `hour` is due at `local`, or None outside its window. Not beyond
    midnight: what the day held is over then."""
    return local.date() if 0 <= local.hour - hour < WINDOW_HOURS else None


def _claim(db: Session, user: User, day: date) -> bool:
    """Mark the day as looked at; False if it was before."""
    done = db.execute(
        update(User)
        .where(User.id == user.id, or_(User.morning_sent_on.is_(None), User.morning_sent_on < day))
        .values(morning_sent_on=day)
    )
    db.commit()
    return done.rowcount == 1


def run_due(
    db: Session, now: datetime, transport: httpx.AsyncBaseTransport | None = None
) -> list[tuple[Target, Message]]:
    """The messages that are due now; each day is claimed before it is returned to be sent."""
    if get_push_settings() is None:
        return []
    local = now.astimezone(get_zone(get_default_timezone_name())).replace(tzinfo=None)
    items: list[tuple[Target, Message]] = []
    for user_id, devices in _subscriptions(db, now).items():
        user = db.get(User, user_id)
        day = _window_day(local, user.morning_hour)
        if day is None or not user.is_active or (user.morning_sent_on is not None and user.morning_sent_on >= day):
            continue
        locale = pick_locale(user.locale, devices[0].locale)
        today = asyncio.run(today_service.today(db, user, day, locale=locale, transport=transport))
        silent = any(source.status == "error" for source in today.sources)
        if silent and local < datetime(day.year, day.month, day.day, user.morning_hour) + timedelta(minutes=PATIENCE):
            continue
        if not _claim(db, user, day):
            continue
        for device in devices:
            words = pick_locale(user.locale, device.locale)
            body = text_of(today, local, words)
            if body is not None:
                items.append((push.target_of(device), Message(_WORDS[words]["title"], body, "/", "morning")))
    return items


def run_scheduled() -> None:
    """One round of the loop, with its own database session."""
    with SessionLocal() as db:
        items = run_due(db, datetime.now(UTC))
        if items:
            push.deliver(db, items)


def test_items(db: Session, user: User, session_id: int, now: datetime) -> list[tuple[Target, Message]]:
    """A test message to this device only."""
    return [
        (
            push.target_of(device),
            Message(*_WORDS[pick_locale(user.locale, device.locale)]["test"], "/profile", "test"),
        )
        for device in _subscriptions(db, now, user.id).get(user.id, [])
        if device.session_id == session_id
    ]


def deliver_later(background: BackgroundTasks, db: Session, items: list[tuple[Target, Message]]) -> None:
    bind = db.get_bind()

    def run() -> None:
        with Session(bind=bind) as session:
            push.deliver(session, items)

    background.add_task(run)


def export_rows(db: Session, user: User) -> dict:
    """For "my data": the hour, and which devices receive the message."""
    rows = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id))
    return {
        "hour": user.morning_hour,
        "devices": [
            {
                "created_at": row.created_at.isoformat(),
                "last_success_at": row.last_success_at.isoformat() if row.last_success_at else None,
                "push_service": row.endpoint.split("/")[2],
            }
            for row in rows
        ],
    }
