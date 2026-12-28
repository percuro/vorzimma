"""The areas of the overview (area_service.py): what is read there and what can be changed.

What an app sends is checked against the same models that go to the browser: everything the pages do
not show is left out, and an answer that does not fit is no answer.
"""

from datetime import date
from typing import Annotated, Literal, Self

from pydantic import BaseModel, Field, NaiveDatetime, field_validator, model_validator

# Chosen by the browser for one new entry, so that it is entered only once
Once = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")]
Number = Annotated[int, Field(ge=1)]
Km = Annotated[int, Field(ge=0, le=5_000_000)]


def _filled(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Empty")
    return value


# --- Food (kochma) ----------------------------------------------------------------------------


class Slot(BaseModel):
    """A meal of the household's day."""

    id: int
    name: str


class RecipeRef(BaseModel):
    id: int


class PlanEntry(BaseModel):
    id: int
    day: date
    slot_id: int | None
    kind: Literal["recipe", "leftovers", "note", "product"]
    title: str | None
    # Of kind "recipe"
    recipe: RecipeRef | None = None
    servings: int | None = None
    done: bool = False
    version: int
    # The recipe's page in the app (source_kinds.entry_path); never what the app sent
    path: str | None = None


class KitchenWeek(BaseModel):
    # Monday
    start: date
    today: date
    slots: list[Slot]
    entries: list[PlanEntry]


class Recipe(BaseModel):
    id: int
    title: str
    servings: int
    last_cooked_on: date | None = None


class Unit(BaseModel):
    name: str
    plural: str | None = None


class Product(BaseModel):
    name: str
    singular: str | None = None
    plural: str | None = None


class ShoppingLine(BaseModel):
    id: int
    product: Product
    # A whole number or a fraction: "200", "3/2"
    amount: str | None = None
    unit: Unit | None = None
    note: str | None = None
    checked: bool
    version: int


class ShoppingList(BaseModel):
    items: list[ShoppingLine]


class MealWrite(BaseModel):
    """A recipe, or in words what there is."""

    day: date
    slot_id: Number | None = None
    recipe_id: Number | None = None
    note: str | None = Field(default=None, max_length=200)
    servings: int | None = Field(default=None, ge=1, le=99)
    once: Once

    @model_validator(mode="after")
    def one_of(self) -> Self:
        self.note = (self.note or "").strip() or None
        if (self.recipe_id is None) == (self.note is None):
            raise ValueError("Send either recipe_id or note")
        return self


class MealUpdate(BaseModel):
    """Only the fields sent change. Another recipe is another meal: see MealWrite and /swap."""

    version: int
    day: date | None = None
    slot_id: Number | None = None
    servings: int | None = Field(default=None, ge=1, le=99)


class ShoppingUpdate(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    version: int

    strip_text = field_validator("text")(_filled)


# --- Car (fahrma) -----------------------------------------------------------------------------


class OpenTrip(BaseModel):
    id: int
    date: date
    start_km: int
    # Who entered it
    name: str
    mine: bool


class DriveCar(BaseModel):
    id: int
    name: str
    # The odometer after the last trip: the proposal for setting off
    last_km: int
    open_trip: OpenTrip | None = None


class DrivePerson(BaseModel):
    id: int
    name: str
    me: bool


class Reservation(BaseModel):
    id: int
    car_id: int
    user_id: int
    # As the clock on the wall of the group shows it
    starts_at: NaiveDatetime
    ends_at: NaiveDatetime
    note: str | None = None
    created_by: int


class DriveIn(BaseModel):
    today: date
    cars: list[DriveCar]
    people: list[DrivePerson]


class CarRead(DriveIn):
    # From today on, the soonest first
    reservations: list[Reservation]


class ReservationWrite(BaseModel):
    car_id: Number
    # Whom it is for
    user_id: Number
    starts_at: NaiveDatetime
    ends_at: NaiveDatetime
    note: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def in_order(self) -> Self:
        if self.ends_at <= self.starts_at:
            raise ValueError("The end is before the start")
        self.note = (self.note or "").strip() or None
        return self


class TripStart(BaseModel):
    car_id: Number
    # The group's today, as the page showed it
    date: date
    start_km: Km
    # Who drives along and shares the costs, in equal parts
    people: list[Number] = Field(min_length=1, max_length=20)
    note: str | None = Field(default=None, max_length=200)
    once: Once


class TripFinish(BaseModel):
    end_km: Km
    once: Once


# --- Tasks (machma) ---------------------------------------------------------------------------


class TaskList(BaseModel):
    id: int
    name: str
    archived: bool = False


Freq = Literal["once", "day", "week", "month", "year"]


class Rule(BaseModel):
    freq: Freq = "once"
    interval: int = 1


class Task(BaseModel):
    id: int
    list_id: int
    title: str
    note: str | None = None
    rule: Rule
    # As shown: moved past the days the task rests on; None = some day
    due_on: date | None = None
    # The date that is ticked off or skipped
    stored_due_on: date | None = None
    assign_mode: Literal["person", "rotation", "open"]
    # Whom it is for now: the person, or whose turn it is; None = anyone
    assignee_id: int | None = None
    rotation: list[int]
    status: Literal["overdue", "today", "soon", "later", "paused", "someday", "closed"]
    overdue_days: int = 0
    version: int
    # The task's page in the app, like PlanEntry.path
    path: str | None = None


class BoardIn(BaseModel):
    today: date
    lists: list[TaskList]
    tasks: list[Task]


class TaskPerson(BaseModel):
    id: int
    name: str


class PeopleIn(BaseModel):
    people: list[TaskPerson]


class BoardRead(BoardIn):
    people: list[TaskPerson]


class TaskCreate(BaseModel):
    list_id: Number
    title: str = Field(min_length=1, max_length=120)
    note: str | None = Field(default=None, max_length=1000)
    # None = some day; the first date of a task that repeats (then today without one)
    due_on: date | None = None
    # The finer rules (every second Tuesday, the last of the month) are machma's
    repeat: Freq = "once"
    # None = anyone
    assignee_id: Number | None = None
    once: Once

    strip_title = field_validator("title")(_filled)


class TaskUpdate(BaseModel):
    """Only the fields sent change."""

    version: int
    title: str | None = Field(default=None, min_length=1, max_length=120)
    note: str | None = Field(default=None, max_length=1000)
    list_id: Number | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str | None) -> str | None:
        return None if value is None else _filled(value)


class TaskPostpone(BaseModel):
    version: int
    due_on: date


class TaskSkip(BaseModel):
    version: int
    # The date the page showed
    occurrence: date | None = None
    once: Once


class TaskDone(TaskSkip):
    # Whom it counts for; None = whom it is for, else whoever ticks it off
    done_by: Number | None = None


class TaskLogged(BaseModel):
    """What undo needs."""

    entry_id: int


class LoggedIn(BaseModel):
    """machma's entry in its log: `{"completion": {"id": …}}`."""

    class Completion(BaseModel):
        id: int

    completion: Completion


class TaskHandOver(BaseModel):
    version: int
    # Of the task as the page showed it: with turns it is that person's turn next, otherwise it is theirs
    assign_mode: Literal["person", "rotation", "open"]
    # None = anyone (not with turns)
    user_id: Number | None = None

    @model_validator(mode="after")
    def someones_turn(self) -> Self:
        if self.assign_mode == "rotation" and self.user_id is None:
            raise ValueError("Say whose turn it is")
        return self


# --- Habits (pomale) --------------------------------------------------------------------------


class HabitDay(BaseModel):
    date: date
    state: Literal["not_planned", "open", "done", "extra_done", "future", "paused", "partial"]
    value: int | None = None
    target: int | None = None


class HabitDays(BaseModel):
    id: int
    name: str
    goal_type: Literal["days", "weekly_count", "quantity"]
    unit: str | None = None
    archived: bool = False
    days: list[HabitDay]


class HabitsRead(BaseModel):
    # pomale's today in the person's time zone
    today: date
    habits: list[HabitDays]


# --- Money (teilma) ---------------------------------------------------------------------------


class SharedPerson(BaseModel):
    user_id: int
    display_name: str
    me: bool
    # Above 0 gets money, below 0 owes, in the group's currency
    balance_cents: int


class SharedGroup(BaseModel):
    id: int
    name: str
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    today: date
    people: list[SharedPerson]


class SharedBalance(BaseModel):
    """What is open between the person and somebody else, over all groups: above 0 they get it."""

    user_id: int
    display_name: str
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    cents: int


class SharedRead(BaseModel):
    groups: list[SharedGroup]
    people: list[SharedBalance]


class ExpenseWrite(BaseModel):
    group_id: Number
    title: str = Field(min_length=1, max_length=120)
    date: date
    amount_cents: int = Field(gt=0, le=100_000_000)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    # Left out: the person themselves, and everyone in the group in equal parts
    payer_id: Number | None = None
    people: list[Number] | None = Field(default=None, min_length=1, max_length=50)
    once: Once

    strip_title = field_validator("title")(_filled)
