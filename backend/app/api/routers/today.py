"""The overview's page: today from every app the household uses."""

from datetime import date

import httpx
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_user
from app.api.dependencies.clock import get_today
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
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
    refresh: bool = False,
):
    """One entry per app: `ok` with its data, `unconfigured` (a key or setting is missing) or
    `error` (the app did not answer as expected). One app failing never hides the others.

    refresh=true asks again the apps whose last answer was an error ("try again" on a card)."""
    locale = user.locale or (request.headers.get("Accept-Language") or "")[:100] or None
    return await today_service.today(db, user, day, locale=locale, transport=transport, refresh=refresh)
