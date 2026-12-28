"""The screen on the wall, `/display`: meals, tasks and appointments of the coming days, for everybody
who stands in front of it, without an account.

An admin sets it up and gets a code that lets exactly one device in, once, within a day. The device
then has a cookie of its own that opens this one page and nothing else: no session, no person, no
entry can be changed. A new code replaces the device, removing the display ends it.

What it shows is what the admin who set it up would read (their connected apps, otherwise the
household's keys), but only from the kinds in SHOWN: habits, money, the car and training belong to one
person and are not even asked for. It therefore ends when that account is deactivated or deleted.
"""

import secrets
from datetime import date, datetime, timedelta

import httpx
from fastapi import Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import __version__
from app.config import get_default_timezone_name, get_public_url
from app.errors import AppError
from app.models.display import Display
from app.models.user import User
from app.schemas.days import DaysSource
from app.schemas.display import (
    DisplayCode,
    DisplayRead,
    WallDay,
    WallEvent,
    WallMeal,
    WallMissing,
    WallRead,
    WallTask,
)
from app.services import days_service, security_log
from app.services.auth_service import (
    LAST_SEEN_INTERVAL,
    USER_AGENT_MAX_LENGTH,
    AuthService,
    cookie_settings,
    utcnow,
)
from app.services.client_address import client_ip
from app.services.devices import describe_user_agent
from app.services.login_rate_limiter import LoginRateLimiter

COOKIE_NAME = "app_display"
# The kinds a screen shows; everything else belongs to one person
SHOWN = ("kochma", "machma", "calendar")
# Today and the six days after it
DAYS = 7
CODE_EXPIRY = timedelta(hours=24)
# A screen that has not asked for this long is not there any more. Browsers keep a cookie 400 days at most
IDLE = timedelta(days=90)
COOKIE_SECONDS = 400 * 24 * 3600
MAX_DISPLAYS = 20
# Read off one screen and typed in on another: no letters and digits that look alike, in groups of four.
# 30 characters, 12 of them: over 58 bits, for a day, behind the limit below
ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
CODE_LENGTH = 12

display_rate_limiter = LoginRateLimiter("display", account_limit=10, ip_limit=10)


def new_code() -> str:
    code = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))
    return "-".join(code[start : start + 4] for start in range(0, CODE_LENGTH, 4))


def _hash_code(code: str) -> str:
    """However it was typed: small letters, spaces or no dashes."""
    return AuthService.hash_token("".join(char for char in code.upper() if char.isalnum()))


def code_invalid() -> AppError:
    return AppError(status.HTTP_404_NOT_FOUND, "display_code_invalid", "This code is wrong, expired or already used")


def not_open() -> AppError:
    return AppError(status.HTTP_401_UNAUTHORIZED, "display_not_open", "This device is not a display")


# --- Administration -------------------------------------------------------------------------------


def read(display: Display, now: datetime | None = None) -> DisplayRead:
    waiting = display.code_hash is not None and display.code_expires_at > (now or utcnow())
    return DisplayRead(
        id=display.id,
        name=display.name,
        created_by=display.created_by.display_name,
        active=display.created_by.is_active,
        created_at=display.created_at,
        opened=display.token_hash is not None,
        device=describe_user_agent(display.user_agent),
        last_seen_at=display.last_seen_at,
        code_expires_at=display.code_expires_at if waiting else None,
    )


def list_all(db: Session) -> list[DisplayRead]:
    return [read(display) for display in db.scalars(select(Display).order_by(Display.name, Display.id))]


def _get(db: Session, display_id: int) -> Display:
    display = db.get(Display, display_id)
    if display is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "display_not_found", "Display not found")
    return display


def _with_code(db: Session, display: Display) -> DisplayCode:
    code = new_code()
    display.code_hash = _hash_code(code)
    display.code_expires_at = utcnow() + CODE_EXPIRY
    db.commit()
    db.refresh(display)
    return DisplayCode(
        display=read(display), url=f"{get_public_url()}/display#{code}", code=code, expires_at=display.code_expires_at
    )


def create(db: Session, admin: User, name: str) -> DisplayCode:
    if db.scalar(select(func.count()).select_from(Display)) >= MAX_DISPLAYS:
        raise AppError(status.HTTP_409_CONFLICT, "displays_full", "Too many displays", max=MAX_DISPLAYS)
    display = Display(name=name, created_by_user_id=admin.id)
    db.add(display)
    security_log.record(db, "admin.display_added", actor=admin, commit=False, display=name)
    return _with_code(db, display)


def renew(db: Session, admin: User, display_id: int) -> DisplayCode:
    """A new code, for another device or one that has lost its cookie. The device before stays until
    the code is used. From now on it is read with this admin's eyes: they give the code out."""
    display = _get(db, display_id)
    display.created_by_user_id = admin.id
    security_log.record(db, "admin.display_code", actor=admin, commit=False, display=display.name)
    return _with_code(db, display)


def remove(db: Session, admin: User, display_id: int) -> None:
    display = _get(db, display_id)
    security_log.record(db, "admin.display_removed", actor=admin, commit=False, display=display.name)
    db.delete(display)
    db.commit()


# --- The device -----------------------------------------------------------------------------------


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(COOKIE_NAME, token, max_age=COOKIE_SECONDS, **cookie_settings())


def open_with(db: Session, code: str, request: Request, response: Response) -> Display:
    """Let this device in; the code is used up."""
    address = client_ip(request)
    display_rate_limiter.check(address, address)
    display = db.scalars(select(Display).where(Display.code_hash == _hash_code(code))).first()
    if display is None or display.code_expires_at <= utcnow() or not display.created_by.is_active:
        security_log.count_failure(db, display_rate_limiter, address, request)
        raise code_invalid()
    token = secrets.token_urlsafe(48)
    display.code_hash = None
    display.code_expires_at = None
    display.token_hash = AuthService.hash_token(token)
    display.user_agent = request.headers.get("User-Agent", "")[:USER_AGENT_MAX_LENGTH] or None
    display.last_seen_at = utcnow()
    security_log.record(
        db, "display.opened", commit=False, display=display.name, device=describe_user_agent(display.user_agent)
    )
    db.commit()
    _set_cookie(response, token)
    return display


def current(db: Session, request: Request, response: Response) -> Display:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise not_open()
    display = db.scalars(select(Display).where(Display.token_hash == AuthService.hash_token(token))).first()
    now = utcnow()
    if display is None or not display.created_by.is_active or now - display.last_seen_at > IDLE:
        raise not_open()
    if now - display.last_seen_at >= LAST_SEEN_INTERVAL:
        display.last_seen_at = now
        db.commit()
        # Keeps a screen that is on from running into the cookie's end
        _set_cookie(response, token)
    return display


def _day(day: date, sources: list[DaysSource]) -> WallDay:
    return WallDay(
        day=day,
        meals=[
            WallMeal(slot=meal.slot, title=meal.title, kind=meal.kind, done=meal.done, daytime=meal.daytime)
            for source in sources
            for meal in source.meals
            if meal.day == day
        ],
        tasks=[
            WallTask(title=task.title, done=task.done, overdue_days=task.overdue_days, name=task.name)
            for source in sources
            for task in source.tasks
            if task.day == day
        ],
        events=[
            WallEvent(
                title=event.title,
                starts_on=event.starts_on,
                ends_on=event.ends_on,
                starts_at=event.starts_at,
                ends_at=event.ends_at,
            )
            for event in sorted(
                (event for source in sources for event in source.events if event.starts_on <= day <= event.ends_on),
                # Whole days first, then by the clock
                key=lambda event: (event.starts_at is not None, event.starts_at or datetime.min, event.title or ""),
            )
        ],
    )


async def wall(
    db: Session,
    display: Display,
    today: date,
    locale: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> WallRead:
    end = today + timedelta(days=DAYS - 1)
    name, backdrop = display.name, display.created_by.backdrop
    answer = await days_service.days(
        db, display.created_by, today, end, today, locale=locale, transport=transport, only=SHOWN
    )
    kinds = {source.kind for source in answer.sources}
    return WallRead(
        name=name,
        version=__version__,
        date=today,
        timezone=get_default_timezone_name(),
        backdrop=backdrop,
        days=[_day(today + timedelta(days=offset), answer.sources) for offset in range(DAYS)],
        has_meals="kochma" in kinds,
        has_tasks="machma" in kinds,
        has_events="calendar" in kinds,
        missing=[
            WallMissing(name=source.name, reason=source.reason) for source in answer.sources if source.status != "ok"
        ],
    )
