"""Screens on the wall (display_service.py): set up by an admin, read by the device itself."""

from datetime import date

import httpx
from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_admin
from app.api.dependencies.clock import get_today
from app.api.routers.today import get_transport
from app.db.database import get_db
from app.models.user import User
from app.schemas.display import DisplayCode, DisplayCreate, DisplayOpen, DisplayOpened, DisplayRead, WallRead
from app.services import display_service

admin_router = APIRouter()
router = APIRouter()


@admin_router.get("", response_model=list[DisplayRead])
def list_displays(db: Session = Depends(get_db)):
    return display_service.list_all(db)


@admin_router.post("", response_model=DisplayCode, status_code=status.HTTP_201_CREATED)
def create_display(data: DisplayCreate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """A new screen and the code that lets one device in, shown only now."""
    return display_service.create(db, admin, data.name)


@admin_router.post("/{display_id}/code", response_model=DisplayCode)
def renew_code(display_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Another code; the device that uses it takes the place of the one before."""
    return display_service.renew(db, admin, display_id)


@admin_router.delete("/{display_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_display(display_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    display_service.remove(db, admin, display_id)


# --- Public: a device with a code, or with the cookie it got for one ------------------------------


@router.post("/open", response_model=DisplayOpened)
def open_display(data: DisplayOpen, request: Request, response: Response, db: Session = Depends(get_db)):
    """The code travels in the body, never in the URL. Wrong ones are counted per address."""
    return DisplayOpened(name=display_service.open_with(db, data.code, request, response).name)


@router.get("", response_model=WallRead)
async def read_display(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """Meals, tasks and appointments of today and the six days after it."""
    display = display_service.current(db, request, response)
    locale = (request.headers.get("Accept-Language") or "")[:100] or None
    return await display_service.wall(db, display, today, locale=locale, transport=transport)
