"""The apps the overview knows and how it reads their day.

- pomale: GET /api/v1/today with each person's own key (scope read): their habits of today.
- kochma: GET /api/v1/groups/{group_id}/today with one key for the household (scope read):
  meals, shopping list, what runs out. Stable in kochma until 2.0.
- machma: GET /api/v1/groups/{group_id}/today with one key for the household (scope read):
  what is due or overdue and whose turn it is. From machma 0.1.0-rc.2.
- fahrma: GET /api/v1/groups/{group_id}/today with each person's own key (scope read):
  reservations of today and tomorrow, running trips and the person's own balance. From fahrma 0.14.
- rennma: GET /api/v1/overview/today with each person's own key (scope read): what is planned and
  what was trained today, the week, the season's goal; from 0.1.0-rc.5 also its balance of the day in
  short (`balance`); …/workouts has all workouts, for the galaxy. From rennma 0.1.0-rc.2.
- leistma: GET /api/v1/overview/today with each person's own key (scope read): what they can still
  spend until payday, and the contracts that are due before then. From leistma 0.1.0-rc.1.
- teilma: GET /api/v1/key/balance with each person's own key (scope balance): what they get back and
  what they owe, over all their groups, a line per currency. From teilma 0.1.0-rc.1.
- calendar: no app but the address of a calendar (ICS), entered by an admin and kept like a key
  (`feed`, calendar_feed.py): the events of today and tomorrow. It has no page to open.

Cards and the dock open an app at its public address, on the page they show: kochma's week, machma's
due tasks and fahrma's dashboard of the household, pomale's today, the start of rennma, leistma
and teilma.
With `pass_login` (the app uses the same login provider) and a person whose account is linked to
that provider, the address carries `?via=provider`: the app then logs them in at the provider at
once instead of showing its login. Opening the page itself, not the app's start that redirects, also
avoids a blank page in the apps up to kochma 1.2, machma rc.2, fahrma 0.14 and pomale 1.1: signed
in, they lost their start's redirect when they took `?via=provider` off the address.

A row of a pane opens the entry itself where the app has a page for it and names the entry
(`entries`, `entry_path`): a reservation or a running trip in fahrma (from 0.16.0), a task in
machma (from 0.1.0-rc.8), a recipe and the shopping list in kochma. The path is built here from
the number the app sent and the household's number, never taken from the app as an address.
A training that was done opens in rennma; a planned one opens the plan. What is due opens its contract
in leistma. pomale has no page per habit.

In the evening the page also shows tomorrow (`tomorrow`): kochma (from 1.4.0) and machma answer
`…/today?date=<tomorrow>`. An app that does not know the parameter answers for today; that answer
names its day, and it is left out. fahrma's day already reaches to the end of tomorrow, and
pomale has no tomorrow.

What everyday life changes is changed here (write_service.py, area_service.py): habits, the plan of
meals and the shopping list, tasks, reservations and trips of the car, shared expenses. Each person
connects an app for that (`connect`: the scopes that are asked for, connect_service.py): they
confirm it in the app and get a key of their own, also for kochma and machma, whose household key
stays for whoever has not connected. A key that was entered by hand can do what it could before
(`writes`): tick off a habit with the scope checkin, a line of the shopping list with shopping, a
task with tick. The first version of each app that can be connected is `connect_from`; from `invite_from` on, an
admin's key can also bring others into the app (`invite`, source_invites.py).

`via_provider_from` is the first version of each app that understands `?via=provider` at all. The
administration warns when an app marked with `pass_login` reports an older one (app_state.py).
"""

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal

from app.config import get_oidc_settings, login_provider_enabled

if TYPE_CHECKING:
    from app.models.source import Source
    from app.models.user import User

KeyHolder = Literal["person", "household"]

# Bringing somebody into the app (source_invites.py). Asked for only when an admin wants to invite
SCOPE_INVITE = "invite"


@dataclass(frozen=True)
class Kind:
    # Who enters the key: each person in their profile, or an admin for the household; None = no data
    key_holder: KeyHolder | None
    # The app needs the household's id (its group in kochma, machma or fahrma)
    needs_group: bool = False
    # The page a card and the dock open, {group} = the household's id (without one: the app's start)
    page: str = ""
    # The first version that understands ?via=provider (logging in at the provider at once)
    via_provider_from: str | None = None
    # The pages of single entries: {group} = the household's id, {id} = the entry's number in the app
    entries: dict[str, str] = field(default_factory=dict)
    # The day can be asked for tomorrow as well (?date=), for the pane "Tomorrow" in the evening
    tomorrow: bool = False
    # The first version that answers for several days at once (…/days?from=&to=), for the week and the
    # planner. None: it has nothing to say there, and is not asked
    days_from: str | None = None
    # The first version that names all workouts of a person at once (…/workouts), for the galaxy
    workouts_from: str | None = None
    # What can be changed from here with a key that may do it (write_service.py)
    writes: Literal["habits", "shopping", "chores"] | None = None
    # What is asked for when somebody connects the app, and the first version that can be connected
    connect: tuple[str, ...] = ()
    connect_from: str | None = None
    # The first version that lets an admin's key bring others in (POST …/connect/invitations)
    invite_from: str | None = None
    # Not an app but a calendar read from an address, which takes the place of the household's key
    feed: bool = False

    @property
    def has_data(self) -> bool:
        return self.key_holder is not None


KINDS: dict[str, Kind] = {
    "pomale": Kind(
        key_holder="person",
        page="/today",
        via_provider_from="1.1.0",
        days_from="1.0.0",
        writes="habits",
        connect=("read", "checkin"),
        connect_from="1.6.0",
        invite_from="1.7.0-rc.1",
    ),
    "kochma": Kind(
        key_holder="household",
        needs_group=True,
        page="/g/{group}/plan",
        via_provider_from="1.2.0",
        entries={"recipe": "/g/{group}/recipes/{id}", "shopping": "/g/{group}/shopping"},
        tomorrow=True,
        days_from="1.5.0",
        writes="shopping",
        connect=("read", "shopping", "kitchen"),
        connect_from="1.8.0",
        invite_from="1.9.0-rc.1",
    ),
    "machma": Kind(
        key_holder="household",
        needs_group=True,
        page="/g/{group}/today",
        via_provider_from="0.1.0-rc.2",
        entries={"task": "/g/{group}/tasks/{id}"},
        tomorrow=True,
        days_from="0.1.0-rc.9",
        writes="chores",
        connect=("read", "tick", "tasks"),
        connect_from="0.1.0-rc.12",
        invite_from="1.0.0-rc.1",
    ),
    "fahrma": Kind(
        key_holder="person",
        needs_group=True,
        page="/g/{group}",
        via_provider_from="0.13.0",
        entries={"reservation": "/g/{group}/reservation/{id}", "trip": "/g/{group}/trip/{id}"},
        days_from="0.17.0",
        connect=("read", "drive"),
        connect_from="0.20.0",
        invite_from="1.0.0-rc.1",
    ),
    "rennma": Kind(
        key_holder="person",
        page="/today",
        via_provider_from="0.1.0-rc.2",
        entries={"activity": "/activities/{id}", "plan": "/plan"},
        days_from="0.1.0-rc.2",
        workouts_from="0.1.0-rc.2",
        connect=("read",),
        connect_from="0.1.0-rc.7",
        invite_from="1.0.0-rc.1",
    ),
    "leistma": Kind(
        key_holder="person",
        page="/",
        via_provider_from="0.1.0-rc.1",
        entries={"contract": "/fixed?open=contract-{id}"},
        connect=("read",),
        connect_from="0.1.0-rc.3",
        invite_from="1.0.0-rc.1",
    ),
    "teilma": Kind(
        key_holder="person",
        page="/",
        via_provider_from="0.1.0-rc.1",
        connect=("balance", "groups"),
        connect_from="0.1.0-rc.2",
        invite_from="1.0.0-rc.1",
    ),
    "calendar": Kind(key_holder="household", feed=True),
}

KindLiteral = Literal["pomale", "kochma", "machma", "fahrma", "rennma", "leistma", "teilma", "calendar"]


def passes_login(source: "Source", user: "User") -> bool:
    """Whether this person comes to the app by way of the provider both log in with."""
    if source.pass_login and user.oidc_linked and get_oidc_settings() is not None:
        return True
    # The provider is this app itself, and somebody has come to the app this way before
    client = source.provider_client if login_provider_enabled() else None
    return client is not None and client.last_used_at is not None


def open_url(source: "Source", user: "User", group_id: int | None = None) -> str:
    """Where a card and the dock open the app for this person (see the module's docstring);
    empty for a calendar, which has no page. `group_id`: the household this person connected."""
    kind = KINDS[source.kind]
    if kind.feed:
        return ""
    group_id = group_id if group_id is not None else source.group_id
    page = ""
    if kind.page and (not kind.needs_group or group_id is not None):
        page = kind.page.format(group=group_id)
    if passes_login(source, user):
        return f"{source.public_url}{page or '/'}?via=provider"
    return f"{source.public_url}{page}"


def entry_path(kind: str, group_id: int | None, entry: str, entry_id: int | None = None) -> str | None:
    """The page of one entry in its app, as a path. None: the app did not name the entry (an
    older version), or the kind has no such page; the row then opens the page of the pane."""
    template = KINDS[kind].entries.get(entry)
    if template is None or ("{group}" in template and group_id is None):
        return None
    if "{id}" in template and entry_id is None:
        return None
    return template.format(group=group_id, id=entry_id)


def address(kind: str, group_id: int | None, name: str) -> str:
    if KINDS[kind].feed:
        # Its own address, whatever is asked
        return ""
    if kind == "pomale":
        return f"/api/v1/{name}"
    if kind in ("rennma", "leistma"):
        return f"/api/v1/overview/{name}"
    if kind == "teilma":
        # What is open between people has no day: it is what it is now, whatever is asked
        return f"/api/v1/key/{name if name.startswith('groups') else 'balance'}"
    if KINDS[kind].needs_group:
        return f"/api/v1/groups/{group_id}/{name}"
    raise ValueError(f"{kind} has no data")


def today_path(kind: str, group_id: int | None) -> str:
    return address(kind, group_id, "today")


def days_path(kind: str, group_id: int | None) -> str:
    return address(kind, group_id, "days")
