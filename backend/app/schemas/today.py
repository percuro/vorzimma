"""The overview's day: one entry per app, and what the apps answered (checked, only what is shown)."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.schemas.calendar import EventItem
from app.services.source_kinds import KeyHolder, KindLiteral

StatusLiteral = Literal["ok", "unconfigured", "error"]
# unconfigured: no_data (the app offers nothing yet), no_key (the person's own key is missing),
# no_household_key (an admin sets it), no_group (the household's number in the app is missing)
# error: timeout, unauthorized (key wrong or revoked), unreachable, invalid (unexpected answer),
# key_unreadable (SECRETS_KEY changed: enter the key again), moved (a calendar's address leads elsewhere),
# too_old (only for several days: the app does not know them yet)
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
    "moved",
    "too_old",
]


# --- What the apps send (only the fields used; anything else is ignored) ---------------------

# The number of an entry in its app, for the link to its page. Optional: versions of the apps
# from before they sent it leave it out, and the row then opens the page of the pane.
EntryId = Annotated[int | None, Field(default=None, ge=1)]


class PomaleWeekIn(BaseModel):
    done: int = Field(ge=0)
    target: int = Field(ge=0)


class PomaleHabitIn(BaseModel):
    id: EntryId
    name: str = Field(max_length=200)
    state: str = Field(max_length=20)
    progress: str | None = Field(default=None, max_length=200)
    # "quantity" has an amount and a target; pomale may add more kinds, which are ticked off
    goal_type: str | None = Field(default=None, max_length=40)
    value: int | None = Field(default=None, ge=0)
    target: int | None = Field(default=None, ge=0)
    unit: str | None = Field(default=None, max_length=60)
    # A weekly goal: how often this week, of how often
    week: PomaleWeekIn | None = None


class PomaleDayIn(BaseModel):
    date: date
    due: int = Field(ge=0)
    done: int = Field(ge=0)


class PomaleTodayIn(BaseModel):
    date: date
    due: int = Field(ge=0)
    done: int = Field(ge=0)
    open: list[PomaleHabitIn] = Field(max_length=500)
    message: str = Field(max_length=2000)
    # The seven days up to today, the oldest first (from pomale 1.3.0)
    last_days: list[PomaleDayIn] | None = Field(default=None, max_length=31)


class PomaleHabitDayIn(BaseModel):
    date: date
    # done, open, partial, extra_done, not_planned, paused, future; it may add more, which do not count
    state: str = Field(max_length=40)
    value: int | None = Field(default=None, ge=0)
    target: int | None = Field(default=None, ge=0)
    # "At most 2 cups" (from pomale 1.7.0): "done" is a limit that is kept, "open" one that is passed
    at_most: bool = False


class PomaleHabitDaysIn(BaseModel):
    id: int = Field(ge=1)
    name: str = Field(max_length=200)
    archived: bool = False
    goal_type: str | None = Field(default=None, max_length=40)
    unit: str | None = Field(default=None, max_length=60)
    days: list[PomaleHabitDayIn] = Field(max_length=31)


class PomaleHabitsIn(BaseModel):
    """GET /days: every habit with its days, also the ones that are done today."""

    habits: list[PomaleHabitDaysIn] = Field(max_length=500)


class KochmaMealIn(BaseModel):
    slot: str | None = Field(default=None, max_length=80)
    kind: str = Field(max_length=20)
    title: str | None = Field(default=None, max_length=300)
    recipe_id: EntryId
    done: bool
    # morning, midday, evening (from kochma 1.4.0; it may add more, which count as none)
    daytime: str | None = Field(default=None, max_length=20)


class KochmaShoppingIn(BaseModel):
    id: EntryId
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
    # For the person whose key asks (from machma 1.0.0-rc.1)
    mine: bool | None = None


class MachmaWeekIn(BaseModel):
    done: int = Field(ge=0)
    total: int = Field(ge=0)


class MachmaPersonIn(BaseModel):
    id: int = Field(ge=1)
    name: str = Field(max_length=200)


class MachmaTodayIn(BaseModel):
    date: date
    due: list[MachmaTaskIn] = Field(max_length=200)
    more: int = Field(ge=0)
    done: int = Field(ge=0)
    # Monday to Sunday: ticked off, of that and what is still due (from machma 0.1.0-rc.8)
    week: MachmaWeekIn | None = None
    # Whom a tick can count for (from machma 0.1.0-rc.10, the first that can be ticked off from outside)
    people: list[MachmaPersonIn] | None = Field(default=None, max_length=100)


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


class RennmaPlannedIn(BaseModel):
    id: EntryId
    # swim, bike, run, strength, other; it may add more, which are shown as other
    sport: str = Field(max_length=20)
    # easy, long, threshold, intervals, strength; it may add more, which are left out
    kind: str | None = Field(default=None, max_length=20)
    minutes: int = Field(ge=0)
    done: bool


class RennmaDoneIn(BaseModel):
    id: EntryId
    sport: str = Field(max_length=20)
    minutes: int = Field(ge=0)
    meters: float | None = Field(default=None, ge=0)


class RennmaWeekIn(BaseModel):
    minutes_done: int = Field(ge=0)
    minutes_planned: int | None = Field(default=None, ge=0)


class RennmaDayIn(BaseModel):
    date: date
    minutes: int = Field(ge=0)


class RennmaGoalIn(BaseModel):
    name: str = Field(max_length=200)
    days_left: int = Field(ge=0)


class RennmaReadinessIn(BaseModel):
    level: str = Field(max_length=20)


class RennmaAdviceIn(BaseModel):
    level: str = Field(max_length=20)
    sport: str | None = Field(default=None, max_length=20)
    minutes_from: int | None = Field(default=None, ge=0)
    minutes_to: int | None = Field(default=None, ge=0)


class RennmaChallengeIn(BaseModel):
    text: str = Field(max_length=200)
    done: bool | None = None


class RennmaBalanceIn(BaseModel):
    asks_feeling: bool = False
    advice: RennmaAdviceIn | None = None
    session: str | None = Field(default=None, max_length=20)
    challenge: RennmaChallengeIn | None = None


class RennmaTodayIn(BaseModel):
    date: date
    planned: list[RennmaPlannedIn] = Field(max_length=50)
    done: list[RennmaDoneIn] = Field(max_length=50)
    week: RennmaWeekIn
    last_days: list[RennmaDayIn] = Field(max_length=62)
    goal: RennmaGoalIn | None = None
    readiness: RennmaReadinessIn | None = None
    # From 0.1.0-rc.5
    balance: RennmaBalanceIn | None = None


class LeistmaFreeIn(BaseModel):
    cents: int
    per_day_cents: int
    until: date
    until_payday: bool
    known_on: date


class LeistmaDueIn(BaseModel):
    contract_id: EntryId
    name: str = Field(max_length=200)
    day: date
    cents: int


class LeistmaTodayIn(BaseModel):
    date: date
    free: LeistmaFreeIn | None
    due: list[LeistmaDueIn] = Field(max_length=400)


class TeilmaTotalIn(BaseModel):
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    owed_to_me_cents: int = Field(ge=0)
    i_owe_cents: int = Field(ge=0)


class TeilmaBalanceIn(BaseModel):
    totals: list[TeilmaTotalIn] = Field(max_length=50)


# --- What the overview sends to the browser ---------------------------------------------------

# Long lists are cut; the card says how many there are and links into the app
MAX_ITEMS = 8
# What can be ticked off here is there as a whole, as far as a household's day goes
MAX_TICKS = 60

# `path` on an entry: its own page in the app (source_kinds.entry_path), put on the app's address
# by the browser. None: the entry has no page of its own, or the app is too old to name it.


class WeekCount(BaseModel):
    done: int
    total: int


class HabitItem(BaseModel):
    # None: a pomale that does not name its habits; they are only shown then
    id: int | None = None
    name: str
    progress: str | None
    done: bool = False
    # Only for an amount ("5 of 8 glasses"): how much, of how much, of what
    value: int | None = None
    target: int | None = None
    unit: str | None = None
    # A weekly goal that is still open: how often this week, of how often
    week: WeekCount | None = None
    # The target is a limit: never open, and done means kept so far
    at_most: bool = False
    # The seven days up to today, the oldest first: how much of it was done, from 0 to 1; None: not due
    days: list[float | None] = []


class DayCount(BaseModel):
    date: date
    due: int
    done: int


class HabitsToday(BaseModel):
    # pomale's own today (its day can end after midnight): the day a tick counts for
    date: date
    due: int
    done: int
    # Every habit due today, the done ones as well; if pomale names only the open ones, those
    items: list[HabitItem]
    # What is to stay below an amount today; it counts nowhere as open or due
    limits: list[HabitItem] = []
    open: list[HabitItem]
    open_count: int
    message: str
    # The seven days up to today, the oldest first, for the small chart; empty with a pomale before 1.3.0
    last_days: list[DayCount] = []


class MealItem(BaseModel):
    slot: str | None
    title: str | None
    # recipe, leftovers, product, note (kochma may add more)
    kind: str
    done: bool
    # The recipe
    path: str | None = None
    # Where in the day the meal belongs; None: kochma does not say (a snack, or a version before 1.4.0)
    daytime: Literal["morning", "midday", "evening"] | None = None


class ExpiringItem(BaseModel):
    name: str
    best_before: date
    leftovers: bool


class ShoppingItem(BaseModel):
    # None: a kochma that does not name its lines; they are only shown then
    id: int | None = None
    text: str


class KitchenToday(BaseModel):
    meals: list[MealItem]
    shopping: list[ShoppingItem]
    shopping_count: int
    # The shopping list
    shopping_path: str | None = None
    expiring: list[ExpiringItem]
    expiring_count: int


class ChoreItem(BaseModel):
    # None: a machma that does not name its tasks
    id: int | None = None
    # The date a tick is for
    due_on: date | None = None
    title: str
    list: str
    # 0 = due today
    overdue_days: int
    # Whose turn it is; None = anyone
    turn_name: str | None
    # That is the person who looks; None: a machma that does not say, or a key that is not their own
    mine: bool | None = None
    path: str | None = None


class Person(BaseModel):
    id: int
    name: str


class ChoresToday(BaseModel):
    # Due today or overdue, the oldest first
    due: list[ChoreItem]
    due_count: int
    # Of what machma sent (at most 20): how many were due before today
    overdue_count: int
    # Ticked off today
    done: int
    # This week, Monday to Sunday: ticked off, of that and what is still due; None with a machma before rc.8
    week: WeekCount | None = None
    # Whom a tick can count for; None: a machma that cannot be ticked off from here
    people: list[Person] | None = None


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


SportLiteral = Literal["swim", "bike", "run", "strength", "other"]
SessionLiteral = Literal["easy", "long", "threshold", "intervals", "strength", "race"]


class SessionItem(BaseModel):
    """A training: planned, or done."""

    sport: SportLiteral
    # Only a planned one has a kind, and only one that rennma knows how to name
    kind: SessionLiteral | None = None
    minutes: int
    meters: float | None = None
    done: bool
    path: str | None = None


class TrainingDay(BaseModel):
    date: date
    minutes: int


class Goal(BaseModel):
    name: str
    days_left: int


AdviceLiteral = Literal["rest", "easy", "steady", "hard"]


class TrainingAdvice(BaseModel):
    """How intense a day without a plan may be."""

    level: AdviceLiteral
    sport: SportLiteral | None
    minutes_from: int | None
    minutes_to: int | None


class Challenge(BaseModel):
    text: str
    # None: nobody can say yet
    done: bool | None


class TrainingBalance(BaseModel):
    """rennma's balance of the day in short: what it suggests, never why."""

    # The person has not said yet how they feel; until then rennma suggests nothing
    asks_feeling: bool
    # Only without a plan
    advice: TrainingAdvice | None
    # Only with a plan, for today's session; None: as planned
    session: Literal["easier", "rest"] | None
    challenge: Challenge | None


class TrainingToday(BaseModel):
    # What is still planned for today, then what was done
    sessions: list[SessionItem]
    minutes_done: int
    # This week; None: no plan
    minutes_planned: int | None
    # The four weeks up to today, the oldest first; empty if rennma sent another number of days
    last_days: list[TrainingDay]
    goal: Goal | None
    # What rennma suggests for today; None: it has nothing to go by, or first asks how the person feels
    readiness: Literal["good", "easy", "rest"] | None
    # None: rennma before 0.1.0-rc.5
    balance: TrainingBalance | None


class MoneyFree(BaseModel):
    # What can still be spent until then, in cents; below zero, so much is missing
    cents: int
    per_day_cents: int
    # The next payday; without one the first day of the next month
    until: date
    until_payday: bool
    # The last day leistma knows the bookings of; what came after it is an estimate
    known_on: date


class DueItem(BaseModel):
    name: str
    day: date
    # What goes off the account, above zero
    cents: int
    path: str | None = None


class MoneyToday(BaseModel):
    # None: leistma has no balance to go by yet
    free: MoneyFree | None
    # From today until then, the next one first
    due: list[DueItem]


class OpenAmount(BaseModel):
    # Above zero; which way it goes stands beside it
    cents: int
    currency: str
    # True: the person gets it back, False: they owe it
    to_me: bool


class SharedToday(BaseModel):
    # What is open over all groups, at most two per currency, euros and the larger way first: what
    # someone gets in one group is not set off against what they owe in another. Empty: all settled,
    # or nothing shared so far
    open: list[OpenAmount]


class CalendarToday(BaseModel):
    # Today and tomorrow, in order; one that began before today and is still on is among them
    events: list[EventItem]
    events_count: int


class TomorrowOfSource(BaseModel):
    """What an app says about tomorrow, from the evening on: only the apps that can be asked for
    another day, and only what the pane "Tomorrow" shows. fahrma's reservations and a calendar's
    events of tomorrow are in their day already."""

    meals: list[MealItem] | None = None
    # What falls due tomorrow (not what is overdue: that stands on today)
    chores: list[ChoreItem] | None = None
    chores_count: int = 0


class TodaySource(BaseModel):
    id: int
    kind: KindLiteral
    name: str
    public_url: str
    # Where the card opens the app for this person: public_url, or with ?via=provider. Empty: a
    # calendar, which has no page
    open_url: str
    key_holder: KeyHolder | None
    # What this person may change in the app, once they have connected it. None: they have not, the key
    # was entered by hand (then only what could always be ticked off here)
    scopes: list[str] | None = None
    status: StatusLiteral
    reason: ReasonLiteral | None = None
    habits: HabitsToday | None = None
    kitchen: KitchenToday | None = None
    chores: ChoresToday | None = None
    car: CarToday | None = None
    training: TrainingToday | None = None
    money: MoneyToday | None = None
    shared: SharedToday | None = None
    calendar: CalendarToday | None = None
    tomorrow: TomorrowOfSource | None = None


class TodayRead(BaseModel):
    date: date
    # From the evening on (TOMORROW_FROM_HOUR): the day after, which the page then shows as well
    tomorrow: date | None = None
    sources: list[TodaySource]
