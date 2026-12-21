"""An event of a calendar as the overview shows it."""

from datetime import date, datetime

from pydantic import BaseModel


class EventItem(BaseModel):
    # None: the calendar shares only that something is on, not what
    title: str | None
    location: str | None
    # The days it is on, both included; the only thing a whole-day event has
    starts_on: date
    ends_on: date
    # On the household's clock (DEFAULT_TIMEZONE), without a zone; None: the whole day
    starts_at: datetime | None = None
    ends_at: datetime | None = None
