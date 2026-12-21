"""The overview's pages: today, or several days, from every app the household uses."""

from datetime import date

import httpx
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_user
from app.api.dependencies.clock import Clock, get_clock, get_today
from app.config import get_tomorrow_from_hour
from app.db.database import get_db
from app.models.user import User
from app.schemas.days import DaysRead
from app.schemas.today import TodayRead
from app.schemas.workouts import WorkoutsRead
from app.services import days_service, today_service, workouts_service

router = APIRouter()


def get_transport() -> httpx.AsyncBaseTransport | None:
    """How the apps are reached; tests replace it with httpx.MockTransport."""
    return None


def _locale(request: Request, user: User) -> str | None:
    return user.locale or (request.headers.get("Accept-Language") or "")[:100] or None


@router.get("/today", response_model=TodayRead)
async def read_today(
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    day: date = Depends(get_today),
    clock: Clock = Depends(get_clock),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
    refresh: bool = False,
):
    """One entry per app: `ok` with its data, `unconfigured` (a key or setting is missing) or
    `error` (the app did not answer as expected). One app failing never hides the others.

    refresh=true asks again the apps whose last answer was an error ("try again" on a card).

    From the evening on (TOMORROW_FROM_HOUR on the instance's clock) `tomorrow` names the day
    after, and the apps that can say something about it carry it in their entry."""
    locale = _locale(request, user)
    from_hour = get_tomorrow_from_hour()
    evening = from_hour is not None and clock.hour() >= from_hour
    return await today_service.today(
        db, user, day, locale=locale, transport=transport, refresh=refresh, with_tomorrow=evening
    )


@router.get("/days", response_model=DaysRead)
async def read_days(
    request: Request,
    start: date = Query(alias="from"),
    end: date = Query(alias="to", description="Included; at most 62 days at once"),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
    refresh: bool = False,
):
    """What the apps and calendars say about several days, for the week and the planner. As with
    today, one app failing never hides the others; `too_old`: the app must be updated first."""
    return await days_service.days(
        db, user, start, end, today, locale=_locale(request, user), transport=transport, refresh=refresh
    )


@router.get("/workouts", response_model=WorkoutsRead)
async def read_workouts(
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
    refresh: bool = False,
):
    """All workouts of the person who asks, oldest first, with their own key for rennma. `source` is
    null when the household has no such app."""
    return await workouts_service.workouts(
        db, user, locale=_locale(request, user), transport=transport, refresh=refresh
    )
