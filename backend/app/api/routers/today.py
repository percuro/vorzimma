"""The overview's page: today from every app the household uses."""

from datetime import date

import httpx
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_user
from app.api.dependencies.clock import Clock, get_clock, get_today
from app.config import get_tomorrow_from_hour
from app.db.database import get_db
from app.models.user import User
from app.schemas.today import TodayRead
from app.services import today_service

router = APIRouter()


def get_transport() -> httpx.AsyncBaseTransport | None:
    """How the apps are reached; tests replace it with httpx.MockTransport."""
    return None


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
    locale = user.locale or (request.headers.get("Accept-Language") or "")[:100] or None
    from_hour = get_tomorrow_from_hour()
    evening = from_hour is not None and clock.hour() >= from_hour
    return await today_service.today(
        db, user, day, locale=locale, transport=transport, refresh=refresh, with_tomorrow=evening
    )
