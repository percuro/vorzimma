"""All workouts of one person (GET /workouts), for the galaxy: read from rennma in one request."""

import datetime

from pydantic import BaseModel, Field

from app.schemas.today import EntryId, ReasonLiteral, SportLiteral
from app.services.source_kinds import KeyHolder

# Ten years with two a day; more is not what we asked for
MAX_WORKOUTS = 7500


class RennmaWorkoutIn(BaseModel):
    id: EntryId
    date: datetime.date
    # A sport this version does not know counts as other
    sport: str = Field(max_length=40)
    minutes: int = Field(ge=0, le=10_000)
    km: float | None = Field(default=None, ge=0, le=10_000)
    # From easy (0) to very hard (4); without a heart rate none
    intensity: int | None = Field(default=None, ge=0, le=4)
    load: int | None = Field(default=None, ge=0, le=100_000)


class RennmaWorkoutsIn(BaseModel):
    workouts: list[RennmaWorkoutIn] = Field(max_length=MAX_WORKOUTS)


class WorkoutItem(BaseModel):
    id: int
    date: datetime.date
    sport: SportLiteral
    minutes: int
    km: float | None = None
    intensity: int | None = None
    load: int | None = None


class WorkoutsSource(BaseModel):
    id: int
    name: str
    open_url: str
    key_holder: KeyHolder | None
    status: str
    reason: ReasonLiteral | None = None
    # With `too_old`: the first version of the app that knows them all
    needs_version: str | None = None
    # The page of one workout in the app, {id} = its number
    path: str
    # Oldest first
    workouts: list[WorkoutItem] = []


class WorkoutsRead(BaseModel):
    # None: no app of this household knows workouts
    source: WorkoutsSource | None
