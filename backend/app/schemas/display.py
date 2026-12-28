"""The screen on the wall: what an admin sets up, and what the screen shows.

The answer to the screen carries no address of an app and no number of an entry: whoever stands in
front of it, or takes it along, gets the text on it and nothing to go on with.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import BackdropLiteral
from app.schemas.today import ReasonLiteral


class DisplayCreate(BaseModel):
    # Where it hangs
    name: str = Field(min_length=1, max_length=80)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("must not be empty")
        return value


class DisplayRead(BaseModel):
    """For the administration."""

    id: int
    name: str
    created_by: str
    # The account it reads with is active; otherwise the screen stays empty
    active: bool
    created_at: datetime
    # A device was let in, and which one
    opened: bool
    device: str | None
    last_seen_at: datetime | None
    # A code that nobody has used yet
    code_expires_at: datetime | None


class DisplayCode(BaseModel):
    display: DisplayRead
    # Shown only now; stored as a hash. The code can be typed in at PUBLIC_URL/display as well
    url: str
    code: str
    expires_at: datetime


class DisplayOpen(BaseModel):
    code: str = Field(min_length=1, max_length=64)


class DisplayOpened(BaseModel):
    name: str


class WallMeal(BaseModel):
    slot: str | None
    title: str | None
    kind: str
    done: bool
    daytime: Literal["morning", "midday", "evening"] | None


class WallTask(BaseModel):
    title: str
    done: bool
    overdue_days: int
    # Whose turn it is, or who did it
    name: str | None


class WallEvent(BaseModel):
    # None: the calendar shares only that something is on
    title: str | None
    starts_on: date
    ends_on: date
    starts_at: datetime | None
    ends_at: datetime | None


class WallDay(BaseModel):
    day: date
    meals: list[WallMeal]
    tasks: list[WallTask]
    events: list[WallEvent]


class WallMissing(BaseModel):
    """An app or calendar that could not be read; the rest is shown all the same."""

    name: str
    reason: ReasonLiteral | None


class WallRead(BaseModel):
    # The screen's own name
    name: str
    # Of the server: a screen that runs for months notices an update by it and loads itself again
    version: str
    # Today on the household's clock, and the time zone that belongs to it
    date: date
    timezone: str
    # The picture behind it, as that of the account it is read with
    backdrop: BackdropLiteral
    # Today first
    days: list[WallDay]
    # Which of the three the household has at all: no heading without an app behind it
    has_meals: bool
    has_tasks: bool
    has_events: bool
    missing: list[WallMissing]
