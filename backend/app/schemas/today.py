"""The overview's day: one entry per app, and what the apps answered (checked, only what is shown)."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.services.source_kinds import KeyHolder, KindLiteral

StatusLiteral = Literal["ok", "unconfigured", "error"]
# unconfigured: no_data (the app offers nothing yet), no_key (the person's own key is missing),
# no_household_key (an admin sets it), no_group (kochma's household number is missing)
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


# --- What the overview sends to the browser ---------------------------------------------------

# Long lists are cut; the card says how many there are and links into the app
MAX_ITEMS = 8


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


class ExpiringItem(BaseModel):
    name: str
    best_before: date
    leftovers: bool


class KitchenToday(BaseModel):
    meals: list[MealItem]
    shopping: list[str]
    shopping_count: int
    expiring: list[ExpiringItem]
    expiring_count: int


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


class TodayRead(BaseModel):
    date: date
    sources: list[TodaySource]
