"""The stand-ins once somebody has connected them: their page to confirm it, the key that is given out
for the code, and what the areas of the overview read and change with it.

After PUT /_e2e {"connect": true} an app reports the first version that can be connected; before that it
is one of those the overview calls too old. After {"invite": true} it reports the first that can also be asked
for an invitation. The page sends back to VORZIMMA_URL, as the real ones do.

What is changed here is kept until the next {"reset": true}. The overview of the day (apps.py) stays as
it is, except for the shopping list and the habits, which both know.
"""

import hashlib
import os
import re
import secrets
from base64 import urlsafe_b64encode
from datetime import UTC, date, datetime, timedelta

CONNECT_FROM = {
    "pomale": "1.6.0",
    "kochma": "1.8.0",
    "machma": "0.1.0-rc.12",
    "fahrma": "0.20.0",
    "rennma": "0.1.0-rc.7",
    "leistma": "0.1.0-rc.3",
    "teilma": "0.1.0-rc.2",
}
INVITE_FROM = {
    "pomale": "1.7.0-rc.1",
    "kochma": "1.9.0-rc.1",
    "machma": "1.0.0-rc.1",
    "fahrma": "1.0.0-rc.1",
    "rennma": "1.0.0-rc.1",
    "leistma": "1.0.0-rc.1",
    "teilma": "1.0.0-rc.1",
}
GROUPS = {"kochma": (3, "Zuhause"), "machma": (2, "Zuhause"), "fahrma": (5, "Zuhause")}
SCOPES = {
    "pomale": ["read", "checkin"],
    "kochma": ["read", "shopping", "calendar", "kitchen"],
    "machma": ["read", "calendar", "tick", "tasks"],
    "fahrma": ["read", "drive"],
    "rennma": ["read", "calendar"],
    "leistma": ["read"],
    "teilma": ["balance", "expenses", "groups"],
}

PAGE = """<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>{kind}</title><h1>{kind} verbinden</h1><p id="scopes"></p><p id="who"></p>
<button id="yes">Zulassen</button> <button id="no">Nicht zulassen</button>
<script>
const asked = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
history.replaceState(null, '', location.pathname);
document.getElementById('scopes').textContent = asked.scopes;
if (asked.invite) document.getElementById('who').textContent = `Neuer Zugang für ${{asked.name}} (@${{asked.username}})`;
document.getElementById('no').onclick = () => location.replace('{back}/connected#error=declined&state=' + asked.state);
document.getElementById('yes').onclick = async () => {{
  const {{ state, code_challenge, scopes }} = asked;
  const body = JSON.stringify({{ state, code_challenge, scopes: scopes.split(','), invite: asked.invite }});
  const answer = await fetch('/api/v1/connect', {{ method: 'POST', body }});
  location.replace((await answer.json()).redirect_to);
}};
</script></html>"""


def today() -> date:
    return datetime.now(UTC).date()


def on(days: int) -> str:
    return (today() + timedelta(days=days)).isoformat()


class Areas:
    def __init__(self) -> None:
        self.connectable: set[str] = set()
        self.inviting: set[str] = set()
        # One-time links that were given out, each with the app it is for
        self.invites: dict[str, str] = {}
        self.used: set[str] = set()
        self.codes: dict[str, tuple[str, str, list[str]]] = {}
        # Key → app and what it may do
        self.keys: dict[str, tuple[str, list[str]]] = {}
        monday = today() - timedelta(days=today().weekday())
        self.meals = {
            1: self.meal(1, today().isoformat(), 2, "Gulasch", 12),
            2: self.meal(2, monday.isoformat(), 1, "Linsensuppe", 7, done=True),
        }
        self.reservations = {
            31: {"id": 31, "car_id": 1, "user_id": 2, "starts_at": f"{today()}T14:00:00",
                 "ends_at": f"{today()}T18:00:00", "note": None, "created_by": 2},
            32: {"id": 32, "car_id": 1, "user_id": 3, "starts_at": f"{on(1)}T07:30:00",
                 "ends_at": f"{on(1)}T09:00:00", "note": None, "created_by": 3},
        }  # fmt: skip
        self.km, self.trip = 48210, None
        self.tasks = {
            41: self.task(41, "Bad putzen", on(-2), "week", assign_mode="rotation", assignee_id=3, rotation=[3, 2]),
            42: self.task(42, "Müll hinaustragen", on(0), rule="week"),
            43: self.task(43, "Fahrrad zum Service", on(4), assign_mode="person", assignee_id=2),
        }
        self.log: dict[int, dict] = {}
        self.cents = -1250
        self.last = 100

    def number(self) -> int:
        self.last += 1
        return self.last

    @staticmethod
    def meal(number: int, day: str, slot: int | None, title: str, recipe: int | None, done: bool = False) -> dict:
        more = {"kind": "recipe", "recipe": {"id": recipe}, "servings": 4} if recipe else {"kind": "note"}
        return {"id": number, "day": day, "slot_id": slot, "title": title, "done": done, "version": 1, **more}

    @staticmethod
    def task(number: int, title: str, due_on: str | None, rule: str = "once", **more) -> dict:
        task = {"id": number, "list_id": 1, "title": title, "note": None, "due_on": due_on, "version": 1}
        anyone = {"assign_mode": "open", "assignee_id": None, "rotation": []}
        return task | {"rule": {"freq": rule, "interval": 1}} | anyone | more


RECIPES = [(12, "Gulasch", on(-20)), (7, "Linsensuppe", on(-2)), (21, "Kaspressknödel", None), (22, "Pizza", on(-9))]
FAR = {"day": 1, "week": 7, "month": 30, "year": 365}


# --- What each app answers: (areas, the numbers in the path, query, body) → status, answer ----------------


def plan(areas, _numbers, query, _body):
    asked = date.fromisoformat(query["week"][0]) if "week" in query else today()
    monday = asked - timedelta(days=asked.weekday())
    week = {(monday + timedelta(days=offset)).isoformat() for offset in range(7)}
    slots = [{"id": 1, "name": "Mittag"}, {"id": 2, "name": "Abend"}]
    entries = [entry for entry in areas.meals.values() if entry["day"] in week]
    return 200, {"start": monday.isoformat(), "today": today().isoformat(), "slots": slots, "entries": entries}


def recipes(_areas, _numbers, _query, _body):
    return 200, [{"id": n, "title": title, "servings": 4, "last_cooked_on": cooked} for n, title, cooked in RECIPES]


def add_meal(areas, _numbers, _query, body):
    title = next((title for n, title, _ in RECIPES if n == body.get("recipe_id")), body.get("note"))
    number = areas.number()
    areas.meals[number] = areas.meal(number, body["day"], body.get("slot_id"), title, body.get("recipe_id"))
    return 201, areas.meals[number]


def change_meal(areas, numbers, _query, body):
    entry = areas.meals.get(numbers[0])
    if entry is None or entry["version"] != body.pop("version"):
        return 409, {"detail": {"code": "version_conflict"}}
    entry.update(body, version=entry["version"] + 1)
    return 200, entry


def drop_meal(areas, numbers, _query, _body):
    return (204, None) if areas.meals.pop(numbers[0], None) else (404, {"detail": {"code": "entry_not_found"}})


def drive(areas, _numbers, _query, _body):
    car = {"id": 1, "name": "Golf", "last_km": areas.km, "open_trip": areas.trip}
    people = [{"id": 2, "name": "Erika", "me": True}, {"id": 3, "name": "Sam", "me": False}]
    return 200, {"today": today().isoformat(), "cars": [car], "people": people}


def reservations(areas, _numbers, _query, _body):
    return 200, sorted(areas.reservations.values(), key=lambda entry: entry["starts_at"])


def reserve(areas, numbers, _query, body):
    number = numbers[0] if numbers else None
    for other in areas.reservations.values():
        if other["id"] != number and other["starts_at"] < body["ends_at"] and body["starts_at"] < other["ends_at"]:
            return 409, {"detail": {"code": "reservation_overlap"}}
    number = number or areas.number()
    areas.reservations[number] = {"note": None, **body, "id": number, "created_by": 2}
    return 201, areas.reservations[number]


def drop_reservation(areas, numbers, _query, _body):
    areas.reservations.pop(numbers[0], None)
    return 204, None


def set_off(areas, _numbers, _query, body):
    if areas.trip:
        return 409, {"detail": {"code": "trip_running"}}
    trip = {"id": areas.number(), "date": body["date"], "start_km": body["start_km"]}
    areas.trip = trip | {"name": "Erika", "mine": True}
    return 201, areas.trip


def come_back(areas, _numbers, _query, body):
    if body["end_km"] < areas.trip["start_km"]:
        return 422, {"detail": {"code": "end_before_start"}}
    areas.km, areas.trip = body["end_km"], None
    return 200, {}


def board(areas, _numbers, _query, _body):
    def shown(task: dict) -> dict:
        days = None if task["due_on"] is None else (date.fromisoformat(task["due_on"]) - today()).days
        status = "someday" if days is None else "overdue" if days < 0 else "today" if days == 0 else "soon"
        return {**task, "stored_due_on": task["due_on"], "status": status, "overdue_days": max(0, -(days or 0))}

    lists = [{"id": 1, "name": "Wohnung"}, {"id": 2, "name": "Garten"}]
    return 200, {"today": today().isoformat(), "lists": lists, "tasks": [shown(task) for task in areas.tasks.values()]}


def add_task(areas, _numbers, _query, body):
    number = areas.number()
    rule = body.get("rule", {"freq": "once"})["freq"]
    task = areas.task(number, body["title"], body.get("due_on") or body.get("anchor_on"), rule=rule)
    more = {key: body[key] for key in ("list_id", "note", "assign_mode", "assignee_id") if key in body}
    areas.tasks[number] = task | more
    return 201, areas.tasks[number]


def of_task(change):
    """A change of one task, as long as it is the one the page showed."""

    def changed(areas, numbers, _query, body):
        task = areas.tasks.get(numbers[0])
        if task is None or task["version"] != body.pop("version"):
            return 409, {"detail": {"code": "version_conflict"}}
        before = dict(task)
        task["version"] += 1
        return 200, change(areas, task, before, body)

    return changed


def _postpone(_areas, task, _before, body):
    task["due_on"] = body["due_on"]
    return task


def _log(areas, task, before, _body):
    if task["rule"]["freq"] == "once":
        areas.tasks.pop(task["id"])
    else:
        task["due_on"] = on(FAR[task["rule"]["freq"]])
    number = areas.number()
    areas.log[number] = before
    return {"completion": {"id": number}}


def _change_task(_areas, task, _before, body):
    task.update({"assignee_id": body.get("next_user_id")} if "next_user_id" in body else body)
    if task["assign_mode"] == "open":
        task["assignee_id"] = None
    return task


def undo(areas, numbers, _query, _body):
    before = areas.log.pop(numbers[0])
    areas.tasks[before["id"]] = {**before, "version": before["version"] + 2}
    return 200, {}


def groups(areas, _numbers, _query, _body):
    people = [
        {"user_id": 2, "display_name": "Erika", "me": True, "balance_cents": -areas.cents},
        {"user_id": 3, "display_name": "Sam", "me": False, "balance_cents": areas.cents},
    ]
    group = {"id": 7, "name": "Wohnung", "currency": "EUR", "today": today().isoformat(), "people": people}
    return 200, {
        "groups": [group],
        "people": [{"user_id": 3, "display_name": "Sam", "currency": "EUR", "cents": -areas.cents}],
    }


def spend(areas, _numbers, _query, body):
    """Paid by Erika, for the two of them."""
    areas.cents -= body["amount_cents"] // 2
    return 201, {"id": areas.number()}


ROUTES = [
    # app, method, path after /api/v1, what the key needs, what it does
    ("kochma", "GET", r"/groups/3/plan", "read", plan),
    ("kochma", "GET", r"/groups/3/recipes", "kitchen", recipes),
    ("kochma", "POST", r"/groups/3/plan/entries", "kitchen", add_meal),
    ("kochma", "PATCH", r"/groups/3/plan/entries/(\d+)", "kitchen", change_meal),
    ("kochma", "DELETE", r"/groups/3/plan/entries/(\d+)", "kitchen", drop_meal),
    ("fahrma", "GET", r"/groups/5/drive", "drive", drive),
    ("fahrma", "GET", r"/groups/5/reservations", "drive", reservations),
    ("fahrma", "POST", r"/groups/5/reservations", "drive", reserve),
    ("fahrma", "PUT", r"/groups/5/reservations/(\d+)", "drive", reserve),
    ("fahrma", "DELETE", r"/groups/5/reservations/(\d+)", "drive", drop_reservation),
    ("fahrma", "POST", r"/groups/5/trips", "drive", set_off),
    ("fahrma", "POST", r"/groups/5/trips/(\d+)/finish", "drive", come_back),
    ("machma", "GET", r"/groups/2/board", "tasks", board),
    ("machma", "POST", r"/groups/2/tasks", "tasks", add_task),
    ("machma", "POST", r"/groups/2/tasks/(\d+)/postpone", "tasks", of_task(_postpone)),
    ("machma", "POST", r"/groups/2/tasks/(\d+)/(?:done|skip)", "tasks", of_task(_log)),
    ("machma", "PATCH", r"/groups/2/tasks/(\d+)", "tasks", of_task(_change_task)),
    ("machma", "POST", r"/groups/2/completions/(\d+)/undo", "tasks", undo),
    ("teilma", "GET", r"/key/groups", "groups", groups),
    ("teilma", "POST", r"/key/groups/7/expenses", "groups", spend),
]


def handle(app, areas: Areas, method: str, path: str, query: dict, entered: set[str]) -> bool:
    """Whether the request was one of these and is answered. `entered`: the keys that somebody typed in,
    which only read here."""
    kind = app.kind
    if kind not in SCOPES:
        return False
    if (method, path) == ("GET", "/connect"):
        page = PAGE.format(kind=kind, back=os.environ.get("VORZIMMA_URL", ""))
        app.send(200, page, "text/html; charset=utf-8")
        return True
    if (method, path) == ("POST", "/api/v1/connect"):
        body = app.body()
        code = secrets.token_urlsafe(24)
        if body.get("invite") and areas.invites.pop(body["invite"], None) != kind:
            app.send(404, {"detail": {"code": "invite_invalid"}})
            return True
        areas.used.add(body.get("invite", ""))
        known = [*SCOPES[kind], "invite"] if kind in areas.inviting else SCOPES[kind]
        scopes = [scope for scope in body["scopes"] if scope in known]
        areas.codes[code] = (kind, body["code_challenge"], scopes)
        back = f"{os.environ.get('VORZIMMA_URL', '')}/connected#code={code}&state={body['state']}"
        app.send(200, {"redirect_to": back})
        return True
    if (method, path) == ("POST", "/api/v1/connect/token"):
        body = app.body()
        of, challenge, scopes = areas.codes.pop(body["code"], ("", "", []))
        proof = urlsafe_b64encode(hashlib.sha256(body["code_verifier"].encode()).digest()).decode().rstrip("=")
        if of != kind or proof != challenge:
            app.send(400, {"detail": {"code": "connect_code_invalid"}})
            return True
        token = f"{'pm' if kind == 'pomale' else 'ak'}_e2e-linked-{secrets.token_urlsafe(24)}"
        areas.keys[token] = (kind, scopes)
        group, name = GROUPS.get(kind, (None, None))
        answer = {"token": token, "scopes": scopes, "account": "Erika"}
        app.send(201, answer | ({"group_id": group, "group_name": name} if group else {}))
        return True
    key = app.key()
    if (method, path) == ("POST", "/api/v1/connect/invitations"):
        if "invite" not in areas.keys.get(key, ("", []))[1]:
            app.send(403, {"detail": {"code": "token_missing_scope"}})
            return True
        # As the apps do: the link before stops working, and who came in with it gets no other one
        earlier = (app.body() or {}).get("instead_of")
        if earlier in areas.used:
            app.send(409, {"detail": {"code": "invite_used"}})
            return True
        areas.invites.pop(earlier, None)
        link = secrets.token_urlsafe(24)
        areas.invites[link] = kind
        expires = datetime.now(UTC) + timedelta(minutes=30)
        app.send(201, {"token": link, "expires_at": expires.isoformat()})
        return True
    if (method, path) == ("DELETE", "/api/v1/connect/token"):
        if areas.keys.pop(key, None):
            app.send(204, "")
        else:
            app.send(401, {"detail": {"code": "token_invalid"}})
        return True
    for of, wanted, pattern, scope, answer in ROUTES:
        match = of == kind and wanted == method and re.fullmatch(f"/api/v1{pattern}", path)
        if not match:
            continue
        may = areas.keys.get(key, ("", ["read"] if key in entered else []))[1]
        if not may:
            app.send(401, {"detail": {"code": "token_invalid"}})
        elif scope not in may:
            app.send(403, {"detail": {"code": "token_missing_scope"}})
        else:
            status, said = answer(areas, [int(number) for number in match.groups()], query, app.body())
            app.send(status, "" if said is None else said)
        return True
    return False
