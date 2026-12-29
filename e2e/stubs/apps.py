"""Stand-ins for the apps in the end-to-end tests: fixed answers, standard library only.

    python3 e2e/stubs/apps.py            pomale on 5601, kochma on 5602, a slow app on 5603,
                                         machma on 5604, fahrma on 5605, a calendar on 5606,
                                         rennma on 5607, leistma on 5608, teilma on 5609

Each answers only the one path the overview reads, and only with the right key, like the real
apps: pomale with a person's key (Bearer pm_…), kochma with the household's key (Bearer ak_…)
for household 3, machma with the household's key for household 2, fahrma with a person's key
for group 5 (each person gets their own reservation marked and their own balance), rennma,
leistma and teilma with a person's key. PUT
/_e2e {"down": true} on a port makes that app answer 503 until it is switched back, to see one card
fail while the others stay; {"reset": true} takes back every tick. Each also answers the health
check (GET /api/health) with a version, as the real apps do.

kochma and fahrma name their entries (recipe_id, id), so their rows open the entry itself; machma
answers like a version from before it did (no id), and its rows stay text.

pomale answers like 1.3.0 (the seven days up to today, `last_days`), kochma like 1.5.0 (each meal's
`daytime`, and `?date=` for another day: the instance asks it for tomorrow in the evening). machma
stands for an app that does not know `?date=` (the real one does since rc.2): it answers for today
whatever is asked, so the pane "Tomorrow" leaves it out; nor does it say how its week went (`week`).

All four answer for several days (/days?from=&to=, for the week and the planner), machma too, whatever
its version says. rennma also knows all its workouts (/overview/workouts), for the galaxy.

With the key ending in "tick" machma answers like rc.10: its tasks have numbers, `people` names whom a
tick counts for, and PUT and DELETE /tasks/<id>/ticks/<date> tick one off and take it back.

pomale and kochma can be written to, like the real ones: PUT /habits/<id>/days/<date>, PATCH and POST
/shopping. The keys ending in "read" may only read and get their 403.

Connecting an app, and what the areas read and change with the key from that, stands in areas.py. Here
such a key counts like the best of those below.

The calendar is a file (/calendar.ics?token=…) with a dentist's appointment today, the holidays from
yesterday on, and the refuse collection tomorrow, as a weekly series. /moved.ics leads elsewhere.
"""

import json
import os
import random
import sys
import threading
import time
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

import areas

POMALE_READ_ONLY = "pm_e2e-erika-read"
POMALE_KEYS = {"pm_e2e-erika-0001", "pm_e2e-sam-0002", POMALE_READ_ONLY}
KOCHMA_KEY = "ak_e2e-household-01"
KOCHMA_READ_ONLY = "ak_e2e-household-read"
KOCHMA_KEYS = {KOCHMA_KEY, KOCHMA_READ_ONLY}
KOCHMA_GROUP = 3
MACHMA_KEY = "ak_e2e-chores-01"
MACHMA_TICK = "ak_e2e-chores-tick"
MACHMA_KEYS = {MACHMA_KEY, MACHMA_TICK}
MACHMA_GROUP = 2
PEOPLE = [{"id": 1, "name": "Emma"}, {"id": 2, "name": "Erika"}, {"id": 3, "name": "Sam"}]
RENNMA_KEY = "ak_e2e-training-erika-01"
LEISTMA_KEY = "ak_e2e-money-erika-01"
TEILMA_KEY = "ak_e2e-shared-erika-01"
# Key → the person it belongs to in fahrma
FAHRMA_KEYS = {"ak_e2e-car-erika-01": "Erika", "ak_e2e-car-sam-02": "Sam"}
FAHRMA_GROUP = 5
FAHRMA_BALANCES = {"Erika": -1240, "Sam": 1240}
CALENDAR_TOKEN = "e2e-calendar-01"
# What a key from connecting counts like
BEST = {
    "pomale": "pm_e2e-erika-0001",
    "kochma": KOCHMA_KEY,
    "machma": MACHMA_TICK,
    "fahrma": "ak_e2e-car-erika-01",
    "rennma": RENNMA_KEY,
    "leistma": LEISTMA_KEY,
    "teilma": TEILMA_KEY,
}
# Longer than the overview waits for an answer (3 s)
SLOW_SECONDS = 5
# What each app reports at /api/health; machma's is older than the first that understands ?via=provider
VERSIONS = {
    "pomale": "1.3.0",
    "kochma": "1.5.0",
    "machma": "0.1.0-rc.1",
    "fahrma": "0.17.0",
    "rennma": "0.1.0-rc.5",
    "leistma": "0.1.0-rc.1",
    "teilma": "0.1.0-rc.1",
}


def today() -> datetime:
    return datetime.now(UTC)


class Kept:
    """What was ticked off and added since the start or the last reset."""

    def __init__(self) -> None:
        # Today's amount of each habit; one without a target is done at 1
        self.habits = {7: 10, 8: 0, 9: 1, 10: 1}
        self.shopping = {number: [text, False] for number, text in enumerate(SHOPPING, 71)}
        self.sent: dict[str, int] = {}
        # Task → whom it was ticked off for (None: whose turn it was)
        self.ticks: dict[int, int | None] = {}
        # Amounts of habits on days before today, by habit and day
        self.past: dict[tuple[int, str], int] = {}
        self.areas = areas.Areas()


SHOPPING = ["Milch", "Brot", "Paprika", "Zwiebeln", "Kümmel"]
# id, name, unit, target
HABITS = [(7, "Lesen", "Seiten", 20), (8, "Spazieren gehen", None, None), (9, "Wasser", None, None)]
# "At most 2 cups": only among the days, never among what is to be done today
LIMIT = (10, "Kaffee", "Tassen", 2)
kept = Kept()


def habit_state(number: int) -> dict:
    _, name, unit, target = next(habit for habit in [*HABITS, LIMIT] if habit[0] == number)
    value = kept.habits[number]
    amount = target is not None
    return {
        "id": number,
        "name": name,
        "goal_type": "quantity" if amount else "days",
        "unit": unit,
        "state": "done" if value >= (target or 1) else "partial" if value else "open",
        "value": value if amount else None,
        "target": target,
        "progress": f"{value} / {target} {unit}" if amount else None,
    }


def pomale_today() -> dict:
    day = today().date()
    states = [habit_state(habit[0]) for habit in HABITS]
    # Three times a week; the sentence is in the language of the account over there, whatever is asked for
    walks = 1 + kept.habits[8]
    states[1] |= {"goal_type": "weekly_count", "week": {"done": walks, "target": 3}, "progress": f"{walks} of 3 this week"}
    still_open = [state for state in states if state["state"] != "done"]
    done = len(states) - len(still_open)
    # The week behind today, the oldest first
    last_days = [
        {"date": (day - timedelta(days=back)).isoformat(), "due": 3, "done": done if back == 0 else back % 3 + 1}
        for back in range(6, -1, -1)
    ]
    return {
        "date": day.isoformat(),
        "due": 3,
        "done": done,
        "open": still_open,
        "message": "Noch zwei für heute.",
        "last_days": last_days,
    }


def kochma_today(day: str | None = None) -> dict:
    """Today, or with ?date= another day: then only its plan (the list and the fridge are always now)."""
    tomorrow = (today() + timedelta(days=1)).date().isoformat()
    if day is not None and day != today().date().isoformat():
        return {
            "day": day,
            "meals": [
                {"slot": "Frühstück", "kind": "recipe", "title": "Porridge", "recipe_id": 4, "done": False,
                 "daytime": "morning"},
                {"slot": "Abend", "kind": "leftovers", "title": None, "recipe_id": 12, "done": False,
                 "daytime": "evening"},
            ],
            "shopping": [],
            "expiring": [],
        }  # fmt: skip
    return {
        "day": today().date().isoformat(),
        "meals": [
            {"slot": "Mittag", "kind": "recipe", "title": "Linsensuppe", "recipe_id": 7, "done": True,
             "daytime": "midday"},
            {"slot": "Abend", "kind": "recipe", "title": "Gulasch", "recipe_id": 12, "done": False,
             "daytime": "evening"},
        ],
        "shopping": [{"id": number, "text": text} for number, (text, checked) in kept.shopping.items() if not checked],
        "expiring": [{"name": "Joghurt", "best_before": tomorrow, "leftovers": False}],
    }  # fmt: skip


def machma_today(ticking: bool = False) -> dict:
    day = today().date()
    answer = {
        "date": day.isoformat(),
        "due": [
            {"title": "Bad putzen", "list": "Wohnung", "due_on": (day - timedelta(days=2)).isoformat(),
             "overdue_days": 2, "turn_name": "Sam"},
            {"title": "Müll hinaustragen", "list": "Wohnung", "due_on": day.isoformat(), "overdue_days": 0,
             "turn_name": None},
        ],
        "more": 0,
        "done": 1,
    }  # fmt: skip
    if not ticking:
        return answer
    # The key is Erika's: "mine" is false for what is somebody else's turn or anybody's
    due = [{**task, "id": number, "mine": False} for number, task in enumerate(answer["due"], 41)]
    return {
        **answer,
        "due": [task for task in due if task["id"] not in kept.ticks],
        "done": 1 + len(kept.ticks),
        "week": {"done": 6 + len(kept.ticks), "total": 9},
        "people": PEOPLE,
    }


def rennma_today() -> dict:
    day = today().date()
    minutes = [0, 45, 0, 62, 30, 0, 95, 0, 50, 0, 70, 40, 0, 110, 0, 45, 30, 60, 0, 0, 120, 35, 0, 55, 0, 65, 40, 0]
    return {
        "date": day.isoformat(),
        "planned": [{"id": 61, "sport": "run", "kind": "easy", "minutes": 45, "done": False}],
        "done": [{"id": 512, "sport": "strength", "minutes": 25, "meters": None}],
        "week": {"from": day.isoformat(), "to": day.isoformat(), "minutes_done": 130, "minutes_planned": 330},
        "last_days": [
            {"date": (day - timedelta(days=27 - index)).isoformat(), "minutes": value}
            for index, value in enumerate(minutes)
        ],
        "goal": {"name": "Halbmarathon", "date": (day + timedelta(days=62)).isoformat(), "days_left": 62},
        "readiness": {"level": "good"},
        # As from 0.1.0-rc.5 on, on a day with a plan
        "balance": {
            "asks_feeling": False,
            "advice": None,
            "session": "easier",
            "challenge": {"text": "2 Liter trinken", "done": None},
        },
    }


def leistma_today() -> dict:
    """Twelve days until payday; the balance was read in yesterday."""
    day = today().date()

    def on(days: int) -> str:
        return (day + timedelta(days=days)).isoformat()

    return {
        "date": day.isoformat(),
        "to_review": 2,
        "free": {
            "cents": 124040,
            "per_day_cents": 10337,
            "until": on(12),
            "until_payday": True,
            "known_on": on(-1),
        },
        "due": [
            {"contract_id": 3, "name": "Strom", "day": on(1), "cents": -7200},
            {"contract_id": 8, "name": "Musikschule", "day": on(5), "cents": -6450},
            {"contract_id": 4, "name": "Haftpflichtversicherung", "day": on(9), "cents": -5890},
        ],
    }


def teilma_balance() -> dict:
    """Something to get and something to owe in euros (two groups), and francs from a journey."""
    return {
        "totals": [
            {"currency": "CHF", "owed_to_me_cents": 0, "i_owe_cents": 3000},
            {"currency": "EUR", "owed_to_me_cents": 12550, "i_owe_cents": 400},
        ]
    }


def rennma_workouts() -> dict:
    """Four and a half years, the same in every run; the last one is the strength training of today."""
    day, chance, workouts = today().date(), random.Random(7), []
    for ago in range(1640, 0, -1):
        if chance.random() > 0.5:
            continue
        sport = chance.choice(["bike", "run", "run", "swim", "strength", "other"])
        minutes, level = chance.randrange(25, 150), min(4, int(chance.expovariate(0.6)))
        speed = {"bike": 0.45, "run": 0.18, "swim": 0.04}.get(sport)
        quiet = chance.random() < 0.06
        workouts.append(
            {"id": len(workouts) + 1, "date": (day - timedelta(days=ago)).isoformat(), "sport": sport,
             "minutes": minutes, "km": speed and round(minutes * speed, 1), "intensity": None if quiet else level,
             "load": None if quiet else round(minutes * (0.6 + 0.5 * level))}
        )  # fmt: skip
    last = {"id": 2512, "date": day.isoformat(), "sport": "strength", "minutes": 25, "km": None}
    return {"today": day.isoformat(), "workouts": [*workouts, {**last, "intensity": 2, "load": 38}]}


def fahrma_today(person: str) -> dict:
    day = today().date()
    tomorrow = day + timedelta(days=1)
    return {
        "date": day.isoformat(),
        "reservations": [
            {"id": 31, "car": "Golf", "starts_at": f"{day}T14:00:00", "ends_at": f"{day}T18:00:00", "name": "Erika",
             "mine": person == "Erika"},
            {"id": 32, "car": "Golf", "starts_at": f"{tomorrow}T07:30:00", "ends_at": f"{tomorrow}T09:00:00",
             "name": "Sam", "mine": person == "Sam"},
        ],
        "open_trips": [],
        "balance": {"cents": FAHRMA_BALANCES[person], "currency": "EUR"},
    }  # fmt: skip


def days_of(kind: str, query: dict, person: str = "") -> dict:
    """The asked days: a meal each evening, the tasks, the car and the habits around today."""
    first, last = (datetime.fromisoformat(query[name][0]).date() for name in ("from", "to"))
    now = today().date()
    every = [first + timedelta(days=offset) for offset in range((last - first).days + 1)]
    answer: dict = {"today": now.isoformat(), "start": first.isoformat(), "end": last.isoformat()}

    def within(entries: list[dict], key: str = "day") -> list[dict]:
        return [entry for entry in entries if first.isoformat() <= entry[key][:10] <= last.isoformat()]

    def at(offset: int) -> str:
        return (now + timedelta(days=offset)).isoformat()

    if kind == "kochma":
        dishes = ["Gulasch", "Linsensuppe", "Kaspressknödel", "Gemüsecurry", "Pizza", "Reste", "Kürbisrisotto"]
        answer["meals"] = [
            {"day": day.isoformat(), "slot": "Abend", "kind": "recipe", "title": dishes[(day - now).days % 7],
             "recipe_id": 12, "done": day < now, "daytime": "evening"}
            for day in every
        ]  # fmt: skip
    elif kind == "machma":
        due = {"list": "Wohnung", "overdue_days": 0, "turn_name": None, "expected": False}
        answer["due"] = within([
            {**due, "day": at(0), "id": 41, "title": "Bad putzen", "overdue_days": 2, "turn_name": "Sam"},
            {**due, "day": at(0), "id": 42, "title": "Müll hinaustragen"},
            {**due, "day": at(9), "id": 43, "title": "Fenster putzen", "turn_name": "Sam"},
            {**due, "day": at(7), "id": 42, "title": "Müll hinaustragen", "expected": True},
        ])  # fmt: skip
        answer["done"] = within([
            {"day": at(0), "id": 44, "title": "Pflanzen gießen", "name": "Erika"},
            {"day": at(-1), "id": 45, "title": "Wäsche", "name": "Sam"},
        ])  # fmt: skip
    elif kind == "fahrma":
        answer["reservations"] = within(fahrma_today(person)["reservations"], "starts_at")
        answer["trips"] = 3 if first <= now <= last else 0
    elif kind == "rennma":
        ahead = {-1: [], 0: [{"id": 61, "sport": "run", "kind": "easy", "minutes": 45, "done": False}],
                 2: [{"id": 62, "sport": "bike", "kind": "long", "minutes": 150, "done": False}]}  # fmt: skip
        back = {-1: [{"id": 511, "sport": "run", "minutes": 65, "meters": 11240.0}],
                0: [{"id": 512, "sport": "strength", "minutes": 25, "meters": None}]}  # fmt: skip
        answer["days"] = [
            {
                "date": day.isoformat(),
                "planned": ahead.get((day - now).days, []),
                "done": back.get((day - now).days, []),
            }
            for day in every
        ]
    else:
        states = ["done", "open", "done"]

        def of(index: int, number: int, target: int | None, day) -> dict:
            if day == now:
                state = habit_state(number)
                return {"date": day.isoformat(), **{key: state[key] for key in ("state", "value", "target")}}
            if (value := kept.past.get((number, day.isoformat()))) is not None:
                state = "done" if value >= (target or 1) else "partial" if value else "open"
            else:
                state = "future" if day > now else states[(index + day.day) % 3]
                value = (target or 1) if state == "done" else 0
            amount = {"value": value, "target": target} if target else {}
            return {"date": day.isoformat(), "state": state, **amount}

        answer["habits"] = [
            {
                "id": number,
                "name": name,
                "archived": False,
                "goal_type": "quantity" if target else "days",
                "unit": unit,
                "days": [of(index, number, target, day) for day in every],
            }
            for index, (number, name, unit, target) in enumerate(HABITS)
        ]
        number, name, unit, target = LIMIT
        limits = [of(0, number, target, day) for day in every]
        for day in limits:
            # Kept up to the amount, passed above it
            if day["state"] != "future":
                day["state"] = "open" if day["value"] > target else "done"
        answer["habits"].append(
            {
                "id": number,
                "name": name,
                "archived": False,
                "goal_type": "quantity",
                "unit": unit,
                "days": [day | {"at_most": True} for day in limits],
            }
        )
    return answer


def calendar() -> str:
    day = today().date()
    ymd = [(day + timedelta(days=offset)).strftime("%Y%m%d") for offset in range(-8, 9)]
    now = 8
    events = [
        ("holidays", f"SUMMARY:Ferien\r\nDTSTART;VALUE=DATE:{ymd[now - 1]}\r\nDTEND;VALUE=DATE:{ymd[now + 5]}"),
        (
            "dentist",
            f"SUMMARY:Zahnarzt\r\nLOCATION:Hauptplatz 1\r\nDTSTART:{ymd[now]}T150000\r\nDTEND:{ymd[now]}T153000",
        ),
        ("refuse", f"SUMMARY:Biomüll\r\nDTSTART;VALUE=DATE:{ymd[now - 6]}\r\nRRULE:FREQ=WEEKLY"),
    ]
    body = "".join(
        f"BEGIN:VEVENT\r\nUID:{uid}@e2e\r\nDTSTAMP:20260101T000000Z\r\n{lines}\r\nEND:VEVENT\r\n"
        for uid, lines in events
    )
    return f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//e2e//EN\r\n{body}END:VCALENDAR\r\n"


class App(BaseHTTPRequestHandler):
    kind = ""
    down = False

    def log_message(self, format, *args):  # noqa: A002 - quiet unless asked
        if os.getenv("STUB_LOG"):
            super().log_message(format, *args)

    def send(self, status: int, body: dict | str, content_type: str = "application/json") -> None:
        data = (body if isinstance(body, str) else json.dumps(body)).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def key(self) -> str:
        value = self.headers.get("Authorization", "")
        return value[7:] if value.startswith("Bearer ") else ""

    def bearer(self) -> str:
        key = self.key()
        return BEST[self.kind] if kept.areas.keys.get(key, ("",))[0] == self.kind else key

    def area(self) -> bool:
        """Whether it was about connecting or one of the areas; then it is answered."""
        url = urlsplit(self.path)
        entered = {"kochma": KOCHMA_KEYS}.get(self.kind, set())
        if type(self).down:
            return False
        return areas.handle(self, kept.areas, self.command, url.path, parse_qs(url.query), entered)

    def body(self) -> dict:
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")

    def do_PUT(self):  # noqa: N802 - http.server's naming
        if self.area():
            return None
        body = self.body()
        if self.path == "/_e2e":
            if body.get("reset"):
                kept.__init__()
            if body.get("connect"):
                kept.areas.connectable.add(self.kind)
            if body.get("invite"):
                kept.areas.inviting.add(self.kind)
            type(self).down = bool(body.get("down"))
            return self.send(200, {"down": type(self).down})
        if self.kind == "machma":
            return self.tick(lambda number: kept.ticks.setdefault(number, body.get("done_by")))
        parts = self.path.split("/")
        if self.kind != "pomale" or len(parts) != 7 or self.path != f"/api/v1/habits/{parts[4]}/days/{parts[6]}":
            return self.send(404, {"detail": "not found"})
        if type(self).down:
            return self.send(503, {"detail": "down"})
        if self.bearer() not in POMALE_KEYS:
            return self.send(401, {"detail": "invalid key"})
        if self.bearer() == POMALE_READ_ONLY:
            return self.send(403, {"detail": {"code": "token.missing_scope"}})
        number = int(parts[-3])
        value = body["value"] if "value" in body else int(body["done"])
        if parts[6] != today().date().isoformat():
            kept.past[number, parts[6]] = value
        else:
            kept.habits[number] = value
        self.send(200, habit_state(number))

    def do_DELETE(self):  # noqa: N802
        if self.area():
            return
        if self.kind == "kochma":
            return self.shopping(self.drop_line)
        self.tick(lambda number: kept.ticks.pop(number, None))

    def tick(self, change) -> None:
        parts = self.path.split("/")
        if self.kind != "machma" or len(parts) != 9 or parts[5] != "tasks" or parts[7] != "ticks":
            return self.send(404, {"detail": "not found"})
        if type(self).down:
            return self.send(503, {"detail": "down"})
        if self.bearer() not in MACHMA_KEYS:
            return self.send(401, {"detail": {"code": "token_invalid"}})
        if self.bearer() != MACHMA_TICK:
            return self.send(403, {"detail": {"code": "token_missing_scope"}})
        change(int(parts[6]))
        self.send(200, {"id": int(parts[6]), "due_on": parts[8], "done": self.command == "PUT", "name": None})

    def shopping(self, change) -> None:
        body = self.body()
        path = f"/api/v1/groups/{KOCHMA_GROUP}/shopping"
        if self.kind != "kochma" or not (self.path == path or self.path.startswith(f"{path}/")):
            return self.send(404, {"detail": "not found"})
        if type(self).down:
            return self.send(503, {"detail": "down"})
        if self.bearer() not in KOCHMA_KEYS:
            return self.send(401, {"detail": {"code": "token_invalid"}})
        if self.bearer() == KOCHMA_READ_ONLY:
            return self.send(403, {"detail": {"code": "token_missing_scope"}})
        change(body)

    def drop_line(self, _body: dict) -> None:
        kept.shopping.pop(int(self.path.rsplit("/", 1)[1]), None)
        self.send(204, "")

    def do_PATCH(self):  # noqa: N802
        if self.area():
            return

        def tick(body: dict) -> None:
            number = int(self.path.rsplit("/", 1)[1])
            line = kept.shopping[number]
            line[:] = [body.get("text", line[0]), body.get("checked", line[1])]
            self.send(200, {"id": number})

        self.shopping(tick)

    def do_POST(self):  # noqa: N802
        if self.area():
            return

        def add(body: dict) -> None:
            # The same line sent twice is added once
            number = kept.sent.setdefault(self.headers["Idempotency-Key"], max(kept.shopping) + 1)
            kept.shopping.setdefault(number, [body["text"], False])
            self.send(201, {"id": number})

        self.shopping(add)

    def do_GET(self):  # noqa: N802
        # The real apps read their parameters from the query; the path alone decides what is asked
        url = urlsplit(self.path)
        path, query = url.path, parse_qs(url.query)
        if path == "/":
            # The app itself, where the cards link to
            return self.send(200, {"app": self.kind})
        if type(self).down:
            return self.send(503, {"detail": "down"})
        if self.area():
            return None
        if self.kind == "slow":
            time.sleep(SLOW_SECONDS)
            return self.send(200, pomale_today())
        if self.kind == "calendar":
            if path == "/moved.ics":
                self.send_response(302)
                self.send_header("Location", "/calendar.ics")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            if path != "/calendar.ics":
                return self.send(404, {"detail": "not found"})
            if query.get("token") != [CALENDAR_TOKEN]:
                return self.send(403, {"detail": "no access"})
            return self.send(200, calendar(), "text/calendar; charset=utf-8")
        if path == "/api/health":
            known = areas.INVITE_FROM if self.kind in kept.areas.inviting else areas.CONNECT_FROM if self.kind in kept.areas.connectable else VERSIONS
            version = known[self.kind]
            return self.send(200, {"status": "ok", "version": version})
        if self.kind == "pomale" and path == "/api/v1/today":
            if self.bearer() not in POMALE_KEYS:
                return self.send(401, {"detail": "invalid key"})
            return self.send(200, pomale_today())
        if self.kind == "pomale" and path == "/api/v1/days":
            if self.bearer() not in POMALE_KEYS:
                return self.send(401, {"detail": "invalid key"})
            return self.send(200, days_of("pomale", query))
        if path.startswith("/api/v1/groups/") and path.endswith("/days"):
            group, keys = {
                "kochma": (KOCHMA_GROUP, dict.fromkeys(KOCHMA_KEYS, "")),
                "machma": (MACHMA_GROUP, dict.fromkeys(MACHMA_KEYS, "")),
                "fahrma": (FAHRMA_GROUP, FAHRMA_KEYS),
            }.get(self.kind, (0, {}))
            if self.bearer() not in keys:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if path != f"/api/v1/groups/{group}/days":
                return self.send(404, {"detail": {"code": "group_not_found"}})
            return self.send(200, days_of(self.kind, query, keys[self.bearer()]))
        if self.kind == "kochma" and path.startswith("/api/v1/groups/") and path.endswith("/today"):
            if self.bearer() not in KOCHMA_KEYS:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if path != f"/api/v1/groups/{KOCHMA_GROUP}/today":
                return self.send(404, {"detail": {"code": "group_not_found"}})
            return self.send(200, kochma_today(query.get("date", [None])[0]))
        if self.kind == "kochma" and path == f"/api/v1/groups/{KOCHMA_GROUP}/shopping":
            if self.bearer() not in KOCHMA_KEYS:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            lines = [
                {"id": number, "product": {"name": text}, "checked": checked, "version": 1}
                for number, (text, checked) in kept.shopping.items()
            ]
            return self.send(200, {"items": lines})
        if self.kind == "machma" and path.startswith("/api/v1/groups/") and path.endswith("/today"):
            if self.bearer() not in MACHMA_KEYS:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if path != f"/api/v1/groups/{MACHMA_GROUP}/today":
                return self.send(403, {"detail": {"code": "token_other_group"}})
            return self.send(200, machma_today(self.bearer() == MACHMA_TICK))
        if self.kind == "rennma" and path.startswith("/api/v1/overview/"):
            if self.bearer() != RENNMA_KEY:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            answers = {"today": rennma_today, "days": lambda: days_of("rennma", query), "workouts": rennma_workouts}
            answer = answers.get(path.removeprefix("/api/v1/overview/"))
            return self.send(200, answer()) if answer else self.send(404, {"detail": "not found"})
        if self.kind == "leistma" and path == "/api/v1/overview/today":
            if self.bearer() != LEISTMA_KEY:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            return self.send(200, leistma_today())
        if self.kind == "teilma" and path == "/api/v1/key/balance":
            if self.bearer() != TEILMA_KEY:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            return self.send(200, teilma_balance())
        if self.kind == "fahrma" and path.startswith("/api/v1/groups/") and path.endswith("/today"):
            person = FAHRMA_KEYS.get(self.bearer())
            if person is None:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if path != f"/api/v1/groups/{FAHRMA_GROUP}/today":
                return self.send(403, {"detail": {"code": "token_other_group"}})
            return self.send(200, fahrma_today(person))
        return self.send(404, {"detail": "not found"})


def serve(kind: str, port: int) -> ThreadingHTTPServer:
    handler = type(f"{kind.title()}App", (App,), {"kind": kind, "down": False})
    server = ThreadingHTTPServer(("0.0.0.0", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def main() -> None:
    base = int(sys.argv[1]) if len(sys.argv) > 1 else 5601
    kinds = ["pomale", "kochma", "slow", "machma", "fahrma", "calendar", "rennma", "leistma", "teilma"]
    for offset, kind in enumerate(kinds):
        serve(kind, base + offset)
    print(", ".join(f"{kind} :{base + offset}" for offset, kind in enumerate(kinds)), flush=True)
    threading.Event().wait()


if __name__ == "__main__":
    main()
