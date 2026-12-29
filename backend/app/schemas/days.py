"""Several days of the household (GET /days): what the week and the planner show, and what of the
apps' answers is read for it."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.calendar import EventItem
from app.schemas.today import (
    DayCount,
    EntryId,
    FahrmaReservationIn,
    KochmaMealIn,
    MealItem,
    ReasonLiteral,
    RennmaDoneIn,
    RennmaPlannedIn,
    ReservationItem,
    SessionItem,
)
from app.services.source_kinds import KeyHolder

# --- What the apps answer: only the fields that are used -----------------------------------------


class RangeIn(BaseModel):
    start: date
    end: date


class PomaleDayIn(BaseModel):
    date: date
    # done, open, partial, extra_done, not_planned, paused, future; it may add more, which do not count
    state: str = Field(max_length=40)
    # A limit is nothing to do
    at_most: bool = False


class PomaleHabitIn(BaseModel):
    days: list[PomaleDayIn] = Field(max_length=100)


class PomaleDaysIn(RangeIn):
    habits: list[PomaleHabitIn] = Field(max_length=500)


class KochmaDayMealIn(KochmaMealIn):
    day: date


class KochmaDaysIn(RangeIn):
    meals: list[KochmaDayMealIn] = Field(max_length=2000)


class MachmaDueIn(BaseModel):
    day: date
    id: EntryId
    title: str = Field(max_length=300)
    list: str = Field(max_length=200)
    overdue_days: int = Field(ge=0)
    turn_name: str | None = Field(default=None, max_length=200)
    expected: bool


class MachmaDoneIn(BaseModel):
    day: date
    id: EntryId
    title: str = Field(max_length=300)
    name: str | None = Field(default=None, max_length=200)


class MachmaDaysIn(RangeIn):
    due: list[MachmaDueIn] = Field(max_length=5000)
    done: list[MachmaDoneIn] = Field(max_length=5000)


class FahrmaDaysIn(RangeIn):
    reservations: list[FahrmaReservationIn] = Field(max_length=2000)
    trips: int = Field(ge=0)


class RennmaPlannedDayIn(BaseModel):
    date: date
    planned: list[RennmaPlannedIn] = Field(max_length=50)
    done: list[RennmaDoneIn] = Field(max_length=50)


class RennmaDaysIn(RangeIn):
    days: list[RennmaPlannedDayIn] = Field(max_length=62)


# --- What the overview answers --------------------------------------------------------------------


class DayMealItem(MealItem):
    day: date


class DayTask(BaseModel):
    # The day it was ticked off, or stands on: an overdue one on today
    day: date
    title: str
    # None: ticked off (machma keeps no list with it)
    list: str | None
    done: bool
    overdue_days: int
    # Whose turn it is, or who did it
    name: str | None
    # A further date of a task that repeats
    expected: bool
    path: str | None


class DaySession(SessionItem):
    day: date


class DaysSource(BaseModel):
    """One app or calendar; which of the lists it fills depends on its kind."""

    id: int
    kind: str
    name: str
    # See TodaySource: where the app opens; empty for a calendar
    open_url: str
    key_holder: KeyHolder | None
    status: Literal["ok", "unconfigured", "error"]
    reason: ReasonLiteral | None = None
    # With too_old: the first version of the app that answers for several days
    needs_version: str | None = None
    meals: list[DayMealItem] = []
    tasks: list[DayTask] = []
    reservations: list[ReservationItem] = []
    # Trips recorded in these days; None: not a car
    trips: int | None = None
    events: list[EventItem] = []
    sessions: list[DaySession] = []
    # Due and done on each day; only for a week or two
    habits: list[DayCount] = []


class DaysRead(BaseModel):
    # Today on the household's clock
    date: date
    # The days answered for, both included
    start: date
    end: date
    sources: list[DaysSource]
