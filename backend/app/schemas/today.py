"""The overview's day: one entry per app, and what the apps answered (checked, only what is shown)."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.services.source_kinds import KeyHolder, KindLiteral

StatusLiteral = Literal["ok", "unconfigured", "error"]
# unconfigured: no_data (the app offers nothing yet), no_key (the person's own key is missing),
# no_household_key (an admin sets it), no_group (the household's number in the app is missing)
# error: timeout, unauthorized (key wrong or revoked), unreachable, invalid (unexpected answer),
# key_unreadable (SECRETS_KEY changed: enter the key again)
ReasonLiteral = Literal[
    "no_data",
    "no_key",
    "no_household_key",
    "no_group",
    "timeout",
    "unauthorized",
    "unreachable",
    "invalid",
    "key_unreadable",
]


# --- What the apps send (only the fields used; anything else is ignored) ---------------------

# The number of an entry in its app, for the link to its page. Optional: versions of the apps
# from before they sent it leave it out, and the row then opens the page of the pane.
EntryId = Annotated[int | None, Field(default=None, ge=1)]


class PomaleHabitIn(BaseModel):
    name: str = Field(max_length=200)
    state: str = Field(max_length=20)
    progress: str | None = Field(default=None, max_length=200)


class PomaleTodayIn(BaseModel):
    date: date
    due: int = Field(ge=0)
    done: int = Field(ge=0)
    open: list[PomaleHabitIn] = Field(max_length=500)
    message: str = Field(max_length=2000)


class KochmaMealIn(BaseModel):
    slot: str | None = Field(default=None, max_length=80)
    kind: str = Field(max_length=20)
    title: str | None = Field(default=None, max_length=300)
    recipe_id: EntryId
    done: bool


class KochmaShoppingIn(BaseModel):
    text: str = Field(max_length=300)


class KochmaExpiringIn(BaseModel):
    name: str = Field(max_length=300)
    best_before: date
    leftovers: bool = False


class KochmaTodayIn(BaseModel):
    day: date
    meals: list[KochmaMealIn] = Field(max_length=200)
    shopping: list[KochmaShoppingIn] = Field(max_length=2000)
    expiring: list[KochmaExpiringIn] = Field(max_length=2000)


class MachmaTaskIn(BaseModel):
    id: EntryId
    title: str = Field(max_length=300)
    list: str = Field(max_length=200)
    due_on: date
    overdue_days: int = Field(ge=0)
    turn_name: str | None = Field(default=None, max_length=200)


class MachmaTodayIn(BaseModel):
    date: date
    due: list[MachmaTaskIn] = Field(max_length=200)
    more: int = Field(ge=0)
    done: int = Field(ge=0)


class FahrmaReservationIn(BaseModel):
    id: EntryId
    car: str = Field(max_length=200)
    # Wall-clock times of the group's time zone
    starts_at: datetime
    ends_at: datetime
    name: str = Field(max_length=200)
    mine: bool


class FahrmaTripIn(BaseModel):
    id: EntryId
    car: str = Field(max_length=200)
    date: date
    start_km: int = Field(ge=0)
    name: str = Field(max_length=200)
    mine: bool


class FahrmaBalanceIn(BaseModel):
    cents: int
    currency: str = Field(min_length=3, max_length=3)


class FahrmaTodayIn(BaseModel):
    date: date
    reservations: list[FahrmaReservationIn] = Field(max_length=200)
    open_trips: list[FahrmaTripIn] = Field(max_length=200)
    balance: FahrmaBalanceIn | None


# --- What the overview sends to the browser ---------------------------------------------------

# Long lists are cut; the card says how many there are and links into the app
MAX_ITEMS = 8

# `path` on an entry: its own page in the app (source_kinds.entry_path), put on the app's address
# by the browser. None: the entry has no page of its own, or the app is too old to name it.


class HabitItem(BaseModel):
    name: str
    progress: str | None


class HabitsToday(BaseModel):
    due: int
    done: int
    open: list[HabitItem]
    open_count: int
    message: str


class MealItem(BaseModel):
    slot: str | None
    title: str | None
    # recipe, leftovers, product, note (kochma may add more)
    kind: str
    done: bool
    # The recipe
    path: str | None = None


class ExpiringItem(BaseModel):
    name: str
    best_before: date
    leftovers: bool


class KitchenToday(BaseModel):
    meals: list[MealItem]
    shopping: list[str]
    shopping_count: int
    # The shopping list
    shopping_path: str | None = None
    expiring: list[ExpiringItem]
    expiring_count: int


class ChoreItem(BaseModel):
    title: str
    list: str
    # 0 = due today
    overdue_days: int
    # Whose turn it is; None = anyone
    turn_name: str | None
    path: str | None = None


class ChoresToday(BaseModel):
    # Due today or overdue, the oldest first
    due: list[ChoreItem]
    due_count: int
    # Of what machma sent (at most 20): how many were due before today
    overdue_count: int
    # Ticked off today
    done: int


class ReservationItem(BaseModel):
    car: str
    starts_at: datetime
    ends_at: datetime
    name: str
    mine: bool
    path: str | None = None


class TripItem(BaseModel):
    car: str
    date: date
    start_km: int
    name: str
    mine: bool
    path: str | None = None


class Balance(BaseModel):
    # > 0: gets money back, < 0: pays
    cents: int
    currency: str


class CarToday(BaseModel):
    # From today to the end of tomorrow
    reservations: list[ReservationItem]
    reservations_count: int
    open_trips: list[TripItem]
    # Only the person's own; None when the app cannot work it out right now
    balance: Balance | None


class TodaySource(BaseModel):
    id: int
    kind: KindLiteral
    name: str
    public_url: str
    # Where the card opens the app for this person: public_url, or with ?via=provider
    open_url: str
    key_holder: KeyHolder | None
    status: StatusLiteral
    reason: ReasonLiteral | None = None
    habits: HabitsToday | None = None
    kitchen: KitchenToday | None = None
    chores: ChoresToday | None = None
    car: CarToday | None = None


class TodayRead(BaseModel):
    date: date
    sources: list[TodaySource]
