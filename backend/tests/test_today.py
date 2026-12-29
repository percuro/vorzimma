"""Today from the apps: each app is read with its key; one that fails never hides the others."""

import asyncio
import json
import unittest
from unittest import mock

import httpx
from sqlalchemy import select

from app.api.dependencies.clock import FixedClock, get_clock
from app.api.routers.today import get_transport
from app.main import app
from app.models.source import SourceKey
from app.services import secret_box, today_service
from tests.support import OIDC_ENV, UsersSetupMixin, link_to_provider

POMALE_TODAY = {
    "date": "2026-11-24",
    "due": 3,
    "done": 1,
    "open": [
        {"id": 1, "name": "Lesen", "cue": None, "goal_type": "daily", "state": "open", "value": None,
         "target": None, "unit": None, "week": None, "progress": None},
        {"id": 2, "name": "Wasser", "cue": None, "goal_type": "quantity", "state": "partial", "value": 3,
         "target": 8, "unit": "Gläser", "week": None, "progress": "3 von 8 Gläsern"},
    ],
    "message": "Noch offen: Lesen, Wasser (3 von 8 Gläsern)",
}  # fmt: skip
KOCHMA_TODAY = {
    "day": "2026-11-24",
    "meals": [
        {"slot": "Mittag", "kind": "recipe", "title": "Linsencurry", "recipe_id": 7, "servings": 4, "done": True},
        {"slot": "Abend", "kind": "leftovers", "title": "Linsencurry", "recipe_id": 7, "servings": 2, "done": False},
    ],
    "shopping": [{"id": i, "text": f"Ding {i}", "version": 1} for i in range(1, 11)],
    "expiring": [
        {"name": "Joghurt", "best_before": "2026-11-25", "amount": 1, "unit": None, "leftovers": False},
        {"name": "Linsencurry", "best_before": "2026-11-24", "amount": None, "unit": None, "leftovers": True},
    ],
}
MACHMA_TODAY = {
    "date": "2026-11-24",
    "due": [
        {"title": f"Aufgabe {i}", "list": "Wohnung", "due_on": "2026-11-20", "overdue_days": 4, "turn_name": "Emma"}
        for i in range(10)
    ],
    "more": 3,
    "done": 2,
}
FAHRMA_TODAY = {
    "date": "2026-11-24",
    "reservations": [
        {
            "car": "Golf",
            "starts_at": "2026-11-24T14:00:00",
            "ends_at": "2026-11-24T18:00:00",
            "name": "Sam",
            "mine": True,
        },
        {
            "car": "Golf",
            "starts_at": "2026-11-25T07:30:00",
            "ends_at": "2026-11-25T09:00:00",
            "name": "Alex",
            "mine": False,
        },
    ],
    "open_trips": [{"car": "Golf", "date": "2026-11-23", "start_km": 48210, "name": "Alex", "mine": False}],
    "balance": {"cents": -2350, "currency": "EUR"},
}
SAM_KEY = "pm_sams-very-own-key-1234"
HOUSEHOLD_KEY = "ak_household-key-5678"
CHORES_KEY = "ak_chores-household-key-9012"
SAM_CAR_KEY = "ak_sams-car-key-3456"


SAM_TRAINING_KEY = "ak_sams-training-key-78"
RENNMA_TODAY = {
    "date": "2026-11-24",
    "planned": [
        {"id": 60, "sport": "swim", "kind": "easy", "minutes": 40, "done": True},
        {"id": 61, "sport": "run", "kind": "threshold", "minutes": 50, "done": False},
    ],
    "done": [{"id": 512, "sport": "swim", "minutes": 41, "meters": 1500}],
    "week": {"from": "2026-11-23", "to": "2026-11-29", "minutes_done": 95, "minutes_planned": 300},
    "last_days": [{"date": f"2026-11-{day:02d}", "minutes": day} for day in range(1, 29)],
    "goal": {"name": "Halbmarathon", "date": "2027-04-04", "days_left": 131},
    "readiness": {"level": "easy"},
}
SAM_MONEY_KEY = "ak_sams-money-key-90"
SAM_SHARED_KEY = "ak_sams-shared-key-91"
TEILMA_BALANCE = {
    "totals": [
        {"currency": "CHF", "owed_to_me_cents": 700, "i_owe_cents": 0},
        {"currency": "CZK", "owed_to_me_cents": 0, "i_owe_cents": 0},
        {"currency": "EUR", "owed_to_me_cents": 12_550, "i_owe_cents": 400},
        {"currency": "HUF", "owed_to_me_cents": 500, "i_owe_cents": 90_000},
    ]
}
LEISTMA_TODAY = {
    "date": "2026-11-24",
    "to_review": 2,
    "free": {
        "cents": 64_210,
        "per_day_cents": 10_701,
        "until": "2026-11-30",
        "until_payday": True,
        "known_on": "2026-11-23",
    },
    "due": [
        {"contract_id": 7, "name": "Strom", "day": "2026-11-25", "cents": -8_900},
        {"contract_id": 9, "name": "Kindergeld", "day": "2026-11-26", "cents": 25_500},
        {"contract_id": 8, "name": "Miete", "day": "2026-11-28", "cents": -95_000},
    ],
}


class FakeApps:
    """pomale at habits.internal, kochma at kitchen.internal, machma at chores.internal and fahrma
    at car.internal; each checks its key."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.pomale: object = POMALE_TODAY
        self.kochma: object = KOCHMA_TODAY
        self.pomale_status = 200
        self.kochma_status = 200
        self.kochma_delay = 0.0
        self.kochma_down = False
        self.machma: object = MACHMA_TODAY
        self.fahrma: object = FAHRMA_TODAY
        self.rennma: object = RENNMA_TODAY
        self.leistma: object = LEISTMA_TODAY
        self.teilma: object = TEILMA_BALANCE
        # What kochma and machma answer for ?date=…; None: like a version that does not know the
        # parameter, the answer for today
        self.kochma_tomorrow: object = None
        self.machma_tomorrow: object = None

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.host.startswith("habits.") and request.url.path == "/api/v1/days":
            # Every habit with its week: test_writes.py. Here pomale cannot say, and nothing is missing
            return httpx.Response(404)
        self.requests.append(request)
        key = request.headers.get("Authorization", "")
        if request.url.host == "habits.internal" and request.url.path == "/api/v1/today":
            if key != f"Bearer {SAM_KEY}":
                return httpx.Response(401, json={"detail": {"code": "not_authenticated"}})
            return self._answer(self.pomale_status, self.pomale)
        if request.url.host == "kitchen.internal" and request.url.path == "/api/v1/groups/4/today":
            if self.kochma_down:
                raise httpx.ConnectError("connection refused", request=request)
            if self.kochma_delay:
                await asyncio.sleep(self.kochma_delay)
            if key != f"Bearer {HOUSEHOLD_KEY}":
                return httpx.Response(401)
            if request.url.params.get("date") and self.kochma_tomorrow is not None:
                return self._answer(200, self.kochma_tomorrow)
            return self._answer(self.kochma_status, self.kochma)
        if request.url.host == "chores.internal" and request.url.path == "/api/v1/groups/2/today":
            if key != f"Bearer {CHORES_KEY}":
                return httpx.Response(401)
            if request.url.params.get("date") and self.machma_tomorrow is not None:
                return self._answer(200, self.machma_tomorrow)
            return self._answer(200, self.machma)
        if request.url.host == "car.internal" and request.url.path == "/api/v1/groups/3/today":
            if key != f"Bearer {SAM_CAR_KEY}":
                return httpx.Response(401)
            return self._answer(200, self.fahrma)
        if request.url.host == "training.internal" and request.url.path == "/api/v1/overview/today":
            return self._answer(200 if key == f"Bearer {SAM_TRAINING_KEY}" else 401, self.rennma)
        if request.url.host == "money.internal" and request.url.path == "/api/v1/overview/today":
            return self._answer(200 if key == f"Bearer {SAM_MONEY_KEY}" else 401, self.leistma)
        if request.url.host == "shared.internal" and request.url.path == "/api/v1/key/balance":
            return self._answer(200 if key == f"Bearer {SAM_SHARED_KEY}" else 401, self.teilma)
        return httpx.Response(404)

    @staticmethod
    def _answer(status: int, body: object) -> httpx.Response:
        if isinstance(body, bytes):
            return httpx.Response(status, content=body)
        return httpx.Response(status, json=body)

    def count(self, host: str) -> int:
        return sum(1 for request in self.requests if request.url.host == host)


class TodayTests(UsersSetupMixin, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.apps = FakeApps()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.apps)
        self.pomale = self.alex.post(
            "/v1/admin/apps",
            json={
                "kind": "pomale",
                "name": "pomale",
                "public_url": "https://habits.example.org",
                "internal_url": "http://habits.internal:8000",
            },
        ).json()
        self.kochma = self.alex.post(
            "/v1/admin/apps",
            json={
                "kind": "kochma",
                "name": "kochma",
                "public_url": "https://kitchen.example.org",
                "internal_url": "http://kitchen.internal:8000",
                "group_id": 4,
            },
        ).json()
        self.machma = self.alex.post(
            "/v1/admin/apps",
            json={
                "kind": "machma",
                "name": "machma",
                "public_url": "https://chores.example.org",
                "internal_url": "http://chores.internal:8000",
                "group_id": 2,
            },
        ).json()
        self.fahrma = self.alex.post(
            "/v1/admin/apps",
            json={
                "kind": "fahrma",
                "name": "fahrma",
                "public_url": "https://car.example.org",
                "internal_url": "http://car.internal:8000",
                "group_id": 3,
            },
        ).json()
        self.alex.put(f"/v1/admin/apps/{self.kochma['id']}/key", json={"key": HOUSEHOLD_KEY})
        self.alex.put(f"/v1/admin/apps/{self.machma['id']}/key", json={"key": CHORES_KEY})
        self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": SAM_KEY})
        self.sam.put(f"/v1/account/keys/{self.fahrma['id']}", json={"key": SAM_CAR_KEY})

    def today(self, client=None) -> dict:
        response = (client or self.sam).get("/v1/today")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def by_kind(self, client=None) -> dict[str, dict]:
        return {entry["kind"]: entry for entry in self.today(client)["sources"]}

    def test_needs_a_session(self):
        self.assertEqual(self.env.client(None).get("/v1/today").status_code, 401)

    def test_the_training_of_a_person(self):
        data = {"kind": "rennma", "name": "rennma", "public_url": "https://training.example.org"}
        rennma = self.alex.post("/v1/admin/apps", json={**data, "internal_url": "http://training.internal:8000"}).json()
        self.assertEqual(self.by_kind()["rennma"]["reason"], "no_key")
        self.sam.put(f"/v1/account/keys/{rennma['id']}", json={"key": SAM_TRAINING_KEY})
        training = self.by_kind()["rennma"]["training"]
        # What is still to come first; the planned one that was done stands once, with its activity
        self.assertEqual(
            [(s["sport"], s["kind"], s["minutes"], s["done"], s["path"]) for s in training["sessions"]],
            [("run", "threshold", 50, False, "/plan"), ("swim", None, 41, True, "/activities/512")],
        )
        self.assertEqual((training["minutes_done"], training["minutes_planned"]), (95, 300))
        self.assertEqual(len(training["last_days"]), 28)
        self.assertEqual(training["goal"], {"name": "Halbmarathon", "days_left": 131})
        self.assertEqual(training["readiness"], "easy")
        # rennma up to rc.4 has no balance to tell
        self.assertIsNone(training["balance"])
        # Nobody else sees it
        self.assertEqual(self.by_kind(self.alex)["rennma"]["reason"], "no_key")
        self.assertIsNone(self.by_kind(self.alex)["rennma"]["training"])

    def balance_of(self, balance: dict) -> dict:
        data = {"kind": "rennma", "name": "rennma", "public_url": "http://training.internal"}
        rennma = self.alex.post("/v1/admin/apps", json=data).json()
        self.sam.put(f"/v1/account/keys/{rennma['id']}", json={"key": SAM_TRAINING_KEY})
        self.apps.rennma = {**RENNMA_TODAY, "balance": balance}
        return self.by_kind()["rennma"]["training"]

    def test_the_balance_of_a_day_without_a_plan(self):
        balance = {
            "asks_feeling": False,
            "advice": {"level": "steady", "sport": "run", "minutes_from": 40, "minutes_to": 60},
            "session": None,
            "challenge": {"text": "Zwei Liter trinken", "done": None},
        }
        training = self.balance_of(balance)
        self.assertEqual(training["balance"], balance)
        self.assertEqual(training["readiness"], "easy")

    def test_before_the_own_impression_nothing_is_said_about_recovery(self):
        training = self.balance_of({"asks_feeling": True, "advice": None, "session": None, "challenge": None})
        self.assertEqual(
            training["balance"], {"asks_feeling": True, "advice": None, "session": None, "challenge": None}
        )
        self.assertIsNone(training["readiness"])

    def test_what_is_new_in_a_balance_is_left_out(self):
        balance = {
            "asks_feeling": False,
            "advice": {"level": "new", "sport": "ski"},
            "session": "new",
            "reason": "anything",
        }
        self.assertEqual(
            self.balance_of(balance)["balance"],
            {"asks_feeling": False, "advice": None, "session": None, "challenge": None},
        )

    def test_a_suggestion_for_the_planned_session(self):
        training = self.balance_of({"asks_feeling": False, "session": "easier"})
        self.assertEqual(training["balance"]["session"], "easier")

    def add_leistma(self) -> dict:
        data = {"kind": "leistma", "name": "leistma", "public_url": "https://money.example.org"}
        return self.alex.post("/v1/admin/apps", json={**data, "internal_url": "http://money.internal:8000"}).json()

    def test_the_money_of_a_person(self):
        leistma = self.add_leistma()
        self.assertEqual(self.by_kind()["leistma"]["reason"], "no_key")
        self.sam.put(f"/v1/account/keys/{leistma['id']}", json={"key": SAM_MONEY_KEY})
        source = self.by_kind()["leistma"]
        self.assertEqual(source["open_url"], "https://money.example.org/")
        self.assertEqual(source["money"]["free"], LEISTMA_TODAY["free"])
        # What goes off, above zero; an income is nothing that is due
        self.assertEqual(
            source["money"]["due"],
            [
                {"name": "Strom", "day": "2026-11-25", "cents": 8_900, "path": "/fixed?open=contract-7"},
                {"name": "Miete", "day": "2026-11-28", "cents": 95_000, "path": "/fixed?open=contract-8"},
            ],
        )
        # Nobody else sees it, not even an admin
        self.assertEqual(self.by_kind(self.alex)["leistma"]["reason"], "no_key")
        self.assertIsNone(self.by_kind(self.alex)["leistma"]["money"])

    def add_teilma(self) -> dict:
        data = {"kind": "teilma", "name": "teilma", "public_url": "https://split.example.org"}
        return self.alex.post("/v1/admin/apps", json={**data, "internal_url": "http://shared.internal:8000"}).json()

    def test_what_is_open_between_people(self):
        teilma = self.add_teilma()
        self.assertEqual(self.by_kind()["teilma"]["reason"], "no_key")
        self.sam.put(f"/v1/account/keys/{teilma['id']}", json={"key": SAM_SHARED_KEY})
        source = self.by_kind()["teilma"]
        self.assertEqual(source["open_url"], "https://split.example.org/")
        # Both ways per currency, never set off; what is settled is not there. Euros first, the larger way first
        self.assertEqual(
            source["shared"]["open"],
            [
                {"cents": 12_550, "currency": "EUR", "to_me": True},
                {"cents": 400, "currency": "EUR", "to_me": False},
                {"cents": 700, "currency": "CHF", "to_me": True},
                {"cents": 90_000, "currency": "HUF", "to_me": False},
                {"cents": 500, "currency": "HUF", "to_me": True},
            ],
        )
        # Nobody else sees it, not even an admin
        self.assertEqual(self.by_kind(self.alex)["teilma"]["reason"], "no_key")
        self.assertIsNone(self.by_kind(self.alex)["teilma"]["shared"])

    def test_nothing_open_a_wrong_key_and_a_broken_answer(self):
        teilma = self.add_teilma()
        self.sam.put(f"/v1/account/keys/{teilma['id']}", json={"key": SAM_SHARED_KEY})
        self.apps.teilma = {"totals": []}
        self.assertEqual(self.by_kind()["teilma"]["shared"], {"open": []})
        eur = {"currency": "EUR", "owed_to_me_cents": 1, "i_owe_cents": 0}
        for broken in ({}, {"totals": [{**eur, "i_owe_cents": -1}]}, {"totals": [{**eur, "currency": "Euro"}]}):
            today_service.forget()
            self.apps.teilma = broken
            source = self.by_kind()["teilma"]
            self.assertEqual((source["status"], source["reason"], source["shared"]), ("error", "invalid", None))
        self.sam.put(f"/v1/account/keys/{teilma['id']}", json={"key": "ak_another-key-of-sam"})
        self.assertEqual(self.by_kind()["teilma"]["reason"], "unauthorized")

    def test_money_without_a_balance_and_from_a_broken_answer(self):
        self.sam.put(f"/v1/account/keys/{self.add_leistma()['id']}", json={"key": SAM_MONEY_KEY})
        self.apps.leistma = {"date": "2026-11-24", "to_review": 0, "free": None, "due": []}
        self.assertEqual(self.by_kind()["leistma"]["money"], {"free": None, "due": []})
        for broken in ({"date": "2026-11-24", "to_review": 0}, {**LEISTMA_TODAY, "free": {"cents": "much"}}):
            today_service.forget()
            self.apps.leistma = broken
            source = self.by_kind()["leistma"]
            self.assertEqual((source["status"], source["reason"], source["money"]), ("error", "invalid", None))

    def test_a_race_among_the_trainings(self):
        data = {"kind": "rennma", "name": "rennma", "public_url": "http://training.internal"}
        rennma = self.alex.post("/v1/admin/apps", json=data).json()
        self.sam.put(f"/v1/account/keys/{rennma['id']}", json={"key": SAM_TRAINING_KEY})
        # rennma from 0.1.0-rc.3 on knows races within a plan; a kind nobody here knows is left out
        planned = [{"id": 61, "sport": "run", "kind": kind, "minutes": 50, "done": False} for kind in ("race", "new")]
        self.apps.rennma = {**RENNMA_TODAY, "planned": planned, "done": []}
        sessions = self.by_kind()["rennma"]["training"]["sessions"]
        self.assertEqual([session["kind"] for session in sessions], ["race", None])

    def test_a_training_without_plan_goal_and_recovery(self):
        data = {"kind": "rennma", "name": "rennma", "public_url": "http://training.internal"}
        rennma = self.alex.post("/v1/admin/apps", json=data).json()
        self.sam.put(f"/v1/account/keys/{rennma['id']}", json={"key": SAM_TRAINING_KEY})
        week = {"minutes_done": 0, "minutes_planned": None}
        self.apps.rennma = {**RENNMA_TODAY, "planned": [], "done": [], "week": week, "goal": None, "last_days": []}
        self.apps.rennma["readiness"] = {"level": "something new"}
        training = self.by_kind()["rennma"]["training"]
        self.assertEqual(
            training,
            {
                "sessions": [],
                "minutes_done": 0,
                "minutes_planned": None,
                "last_days": [],
                "goal": None,
                "readiness": None,
                "balance": None,
            },
        )

    def test_everything_in_order(self):
        body = self.today()
        self.assertEqual(body["date"], "2026-11-24")
        self.assertEqual([s["name"] for s in body["sources"]], ["pomale", "kochma", "machma", "fahrma"])
        sources = {s["kind"]: s for s in body["sources"]}
        habits = sources["pomale"]["habits"]
        self.assertEqual(sources["pomale"]["status"], "ok")
        self.assertEqual((habits["due"], habits["done"], habits["open_count"]), (3, 1, 2))
        water = habits["open"][1]
        self.assertEqual((water["name"], water["progress"]), ("Wasser", "3 von 8 Gläsern"))
        self.assertEqual(habits["message"], POMALE_TODAY["message"])
        kitchen = sources["kochma"]["kitchen"]
        self.assertEqual([m["title"] for m in kitchen["meals"]], ["Linsencurry", "Linsencurry"])
        self.assertEqual((kitchen["shopping_count"], len(kitchen["shopping"])), (10, 10))
        # What runs out first comes first
        self.assertEqual([e["name"] for e in kitchen["expiring"]], ["Linsencurry", "Joghurt"])
        chores = sources["machma"]["chores"]
        self.assertEqual(sources["machma"]["status"], "ok")
        # 10 sent, 3 more beyond them; all 10 were due before today
        counts = (chores["due_count"], len(chores["due"]), chores["overdue_count"], chores["done"])
        self.assertEqual(counts, (13, 8, 10, 2))
        self.assertEqual(
            chores["due"][0],
            {
                "id": None,
                "due_on": "2026-11-20",
                "title": "Aufgabe 0",
                "list": "Wohnung",
                "overdue_days": 4,
                "turn_name": "Emma",
                "mine": None,
                "path": None,
            },
        )
        self.assertEqual(sources["machma"]["public_url"], "https://chores.example.org")
        car = sources["fahrma"]["car"]
        self.assertEqual(sources["fahrma"]["status"], "ok")
        self.assertEqual(
            [(r["starts_at"], r["name"], r["mine"]) for r in car["reservations"]],
            [("2026-11-24T14:00:00", "Sam", True), ("2026-11-25T07:30:00", "Alex", False)],
        )
        self.assertEqual(car["reservations_count"], 2)
        self.assertEqual(
            car["open_trips"][0],
            {"car": "Golf", "date": "2026-11-23", "start_km": 48210, "name": "Alex", "mine": False, "path": None},
        )
        self.assertEqual(car["balance"], {"cents": -2350, "currency": "EUR"})

    def test_keys_go_to_their_own_app_only(self):
        self.today()
        sent = {(r.url.host, r.headers["Authorization"]) for r in self.apps.requests}
        self.assertEqual(
            sent,
            {
                ("habits.internal", f"Bearer {SAM_KEY}"),
                ("kitchen.internal", f"Bearer {HOUSEHOLD_KEY}"),
                ("chores.internal", f"Bearer {CHORES_KEY}"),
                ("car.internal", f"Bearer {SAM_CAR_KEY}"),
            },
        )
        for key in (SAM_KEY, HOUSEHOLD_KEY, CHORES_KEY, SAM_CAR_KEY):
            self.assertNotIn(key, json.dumps(self.today()))

    def test_person_without_a_key(self):
        sources = self.by_kind(self.alex)
        self.assertEqual((sources["pomale"]["status"], sources["pomale"]["reason"]), ("unconfigured", "no_key"))
        self.assertEqual((sources["fahrma"]["status"], sources["fahrma"]["reason"]), ("unconfigured", "no_key"))
        # The household's key serves everybody
        self.assertEqual(sources["kochma"]["status"], "ok")
        self.assertEqual(sources["machma"]["status"], "ok")
        self.assertEqual((self.apps.count("habits.internal"), self.apps.count("car.internal")), (0, 0))

    def test_household_key_or_number_missing(self):
        self.alex.delete(f"/v1/admin/apps/{self.kochma['id']}/key")
        self.assertEqual(self.by_kind()["kochma"]["reason"], "no_household_key")
        self.alex.put(f"/v1/admin/apps/{self.kochma['id']}/key", json={"key": HOUSEHOLD_KEY})
        self.alex.patch(f"/v1/admin/apps/{self.kochma['id']}", json={"group_id": None})
        self.assertEqual(self.by_kind()["kochma"]["reason"], "no_group")

    def test_number_of_the_household_missing_for_machma_and_fahrma(self):
        for source in (self.machma, self.fahrma):
            self.alex.patch(f"/v1/admin/apps/{source['id']}", json={"group_id": None})
        sources = self.by_kind()
        self.assertEqual((sources["machma"]["reason"], sources["fahrma"]["reason"]), ("no_group", "no_group"))
        self.assertEqual((self.apps.count("chores.internal"), self.apps.count("car.internal")), (0, 0))

    def test_unexpected_answers_of_machma_and_fahrma(self):
        self.apps.machma = {"date": "2026-11-24", "due": [{"title": "x"}], "more": 0, "done": 0}
        self.apps.fahrma = {**FAHRMA_TODAY, "balance": {"cents": "a lot", "currency": "EUR"}}
        sources = self.by_kind()
        self.assertEqual((sources["machma"]["status"], sources["machma"]["reason"]), ("error", "invalid"))
        self.assertEqual((sources["fahrma"]["status"], sources["fahrma"]["reason"]), ("error", "invalid"))
        self.assertEqual(sources["pomale"]["status"], "ok")

    def test_fahrma_without_a_balance_right_now(self):
        self.apps.fahrma = {**FAHRMA_TODAY, "balance": None, "reservations": [], "open_trips": []}
        car = self.by_kind()["fahrma"]["car"]
        self.assertEqual(car, {"reservations": [], "reservations_count": 0, "open_trips": [], "balance": None})

    def test_wrong_key(self):
        self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": "pm_revoked-key-0000"})
        sources = self.by_kind()
        self.assertEqual((sources["pomale"]["status"], sources["pomale"]["reason"]), ("error", "unauthorized"))
        self.assertIsNone(sources["pomale"]["habits"])
        self.assertEqual(sources["kochma"]["status"], "ok")

    def test_app_down_or_broken(self):
        cases = [
            ("down", {"kochma_down": True}, "unreachable"),
            ("server error", {"kochma_status": 502}, "unreachable"),
            ("not found", {"kochma_status": 404}, "invalid"),
            ("not json", {"kochma": b"<html>Login</html>"}, "invalid"),
            ("other shape", {"kochma": {"day": "2026-11-24", "meals": "none"}}, "invalid"),
            ("too large", {"kochma": b"[" + b'"x",' * 200_000 + b'"x"]'}, "invalid"),
        ]
        for name, change, reason in cases:
            with self.subTest(name):
                today_service.forget()
                self.apps = FakeApps()
                for attribute, value in change.items():
                    setattr(self.apps, attribute, value)
                sources = self.by_kind()
                self.assertEqual((sources["kochma"]["status"], sources["kochma"]["reason"]), ("error", reason))
                self.assertIsNone(sources["kochma"]["kitchen"])
                # The others are still there
                self.assertEqual(sources["pomale"]["status"], "ok")

    def test_slow_app_times_out_alone(self):
        self.apps.kochma_delay = 1.0
        with mock.patch.object(today_service, "TIMEOUT_SECONDS", 0.2):
            sources = self.by_kind()
        self.assertEqual((sources["kochma"]["status"], sources["kochma"]["reason"]), ("error", "timeout"))
        self.assertEqual(sources["pomale"]["status"], "ok")

    def test_answers_are_kept_a_minute(self):
        self.today()
        self.today()
        self.assertEqual((self.apps.count("habits.internal"), self.apps.count("kitchen.internal")), (1, 1))
        # Each person reads with their own key, so their own answer
        self.today(self.alex)
        self.assertEqual(self.apps.count("kitchen.internal"), 2)
        # A new key is used at once
        self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": "pm_revoked-key-0000"})
        self.assertEqual(self.by_kind()["pomale"]["reason"], "unauthorized")
        self.assertEqual(self.apps.count("habits.internal"), 2)
        # After a minute it is read again
        with mock.patch.object(today_service.time, "monotonic", return_value=today_service.time.monotonic() + 61):
            self.today()
        self.assertEqual(self.apps.count("habits.internal"), 3)

    def test_cards_open_the_app_logged_in_for_people_linked_to_the_provider(self):
        self.alex.patch(f"/v1/admin/apps/{self.pomale['id']}", json={"pass_login": True})
        self.alex.patch(f"/v1/admin/apps/{self.machma['id']}", json={"pass_login": True})
        with mock.patch.dict("os.environ", OIDC_ENV):
            # sam logs in with a password: the apps' own login pages
            self.assertEqual(self.by_kind()["pomale"]["open_url"], "https://habits.example.org/today")
            self.today()
            # Linked now: also an answer kept from before opens with ?via=provider
            link_to_provider(self.env, "sam")
            sources = self.by_kind()
        self.assertEqual(self.apps.count("habits.internal"), 1)
        self.assertEqual(sources["pomale"]["open_url"], "https://habits.example.org/today?via=provider")
        self.assertEqual(sources["machma"]["open_url"], "https://chores.example.org/g/2/today?via=provider")
        # Not marked: the app's own login, then the page
        self.assertEqual(sources["kochma"]["open_url"], "https://kitchen.example.org/g/4/plan")

    def test_cards_open_the_page_they_show(self):
        sources = self.by_kind()
        self.assertEqual(sources["fahrma"]["open_url"], "https://car.example.org/g/3")
        # Without the household's id: the app's start
        self.alex.patch(f"/v1/admin/apps/{self.fahrma['id']}", json={"group_id": None})
        self.assertEqual(self.by_kind()["fahrma"]["open_url"], "https://car.example.org")

    def test_rows_open_the_entry_the_app_names(self):
        self.apps.machma = {**MACHMA_TODAY, "due": [{**MACHMA_TODAY["due"][0], "id": 41}]}
        self.apps.fahrma = {
            **FAHRMA_TODAY,
            "reservations": [{**r, "id": 30 + i} for i, r in enumerate(FAHRMA_TODAY["reservations"])],
            "open_trips": [{**FAHRMA_TODAY["open_trips"][0], "id": 512}],
        }
        sources = self.by_kind()
        self.assertEqual(sources["machma"]["chores"]["due"][0]["path"], "/g/2/tasks/41")
        car = sources["fahrma"]["car"]
        self.assertEqual([r["path"] for r in car["reservations"]], ["/g/3/reservation/30", "/g/3/reservation/31"])
        self.assertEqual(car["open_trips"][0]["path"], "/g/3/trip/512")
        # kochma has always named the recipe; the shopping list is one page
        kitchen = sources["kochma"]["kitchen"]
        self.assertEqual([m["path"] for m in kitchen["meals"]], ["/g/4/recipes/7", "/g/4/recipes/7"])
        self.assertEqual(kitchen["shopping_path"], "/g/4/shopping")
        # pomale has no page per habit
        self.assertNotIn("path", sources["pomale"]["habits"]["open"][0])

    def test_an_app_too_old_to_name_its_entries_still_shows(self):
        # fahrma 0.14 and 0.15, machma up to rc.7: no id; a meal without a recipe has none either
        self.apps.kochma = {
            **KOCHMA_TODAY,
            "meals": [{"slot": "Abend", "kind": "note", "title": "Auswärts", "recipe_id": None, "done": False}],
        }
        sources = self.by_kind()
        self.assertEqual([s["status"] for s in sources.values()], ["ok"] * 4)
        self.assertIsNone(sources["machma"]["chores"]["due"][0]["path"])
        self.assertEqual([r["path"] for r in sources["fahrma"]["car"]["reservations"]], [None, None])
        self.assertIsNone(sources["kochma"]["kitchen"]["meals"][0]["path"])

    def test_a_path_is_only_ever_built_from_a_number(self):
        # An address or anything else in the place of the number is not what the app promised
        for bad in ("https://evil.example/x", "../../admin", "12/../..", 0, -3, 1.5):
            with self.subTest(bad=bad):
                today_service.forget()
                self.apps.fahrma = {**FAHRMA_TODAY, "open_trips": [{**FAHRMA_TODAY["open_trips"][0], "id": bad}]}
                fahrma = self.by_kind()["fahrma"]
                self.assertEqual((fahrma["status"], fahrma["reason"], fahrma["car"]), ("error", "invalid", None))

    def test_numbers_for_the_small_charts(self):
        days = [{"date": f"2026-11-{18 + i}", "due": 4, "done": done} for i, done in enumerate([4, 2, 3, 3, 1, 4, 1])]
        # More than a week is cut to its end; done never exceeds due
        self.apps.pomale = {**POMALE_TODAY, "last_days": [{"date": "2026-11-17", "due": 1, "done": 9}, *days]}
        self.apps.machma = {**MACHMA_TODAY, "week": {"done": 9, "total": 14}}
        sources = self.by_kind()
        self.assertEqual(sources["pomale"]["habits"]["last_days"], days)
        self.assertEqual(sources["machma"]["chores"]["week"], {"done": 9, "total": 14})
        # Apps from before they counted: no chart, everything else as before
        self.apps.pomale, self.apps.machma = POMALE_TODAY, MACHMA_TODAY
        today_service.forget()
        sources = self.by_kind()
        self.assertEqual((sources["pomale"]["habits"]["last_days"], sources["machma"]["chores"]["week"]), ([], None))

    def test_a_weekly_goal_comes_as_numbers(self):
        # pomale's own sentence is in the language of the account over there
        running = {**POMALE_TODAY["open"][0], "goal_type": "weekly_count", "week": {"done": 1, "target": 3}}
        self.apps.pomale = {**POMALE_TODAY, "open": [running, POMALE_TODAY["open"][1]]}
        habits = self.by_kind()["pomale"]["habits"]
        self.assertEqual([habit["week"] for habit in habits["open"]], [{"done": 1, "total": 3}, None])
        self.assertEqual(habits["items"][0]["week"], {"done": 1, "total": 3})

    def test_whose_task_it_is_only_from_the_own_connection(self):
        due = [{**MACHMA_TODAY["due"][0], "id": 40 + n, "mine": mine} for n, mine in enumerate((True, False))]
        self.apps.machma = {**MACHMA_TODAY, "due": due}
        # With the household's key "mine" is about the admin whose key it is
        chores = self.by_kind()["machma"]["chores"]
        self.assertEqual([task["mine"] for task in chores["due"]], [None, None])
        with self.env.SessionLocal() as db:
            key = db.scalar(select(SourceKey).where(SourceKey.source_id == self.fahrma["id"]))
            db.add(
                SourceKey(
                    source_id=self.machma["id"],
                    user_id=key.user_id,
                    secret=secret_box.seal(CHORES_KEY),
                    hint="…3456",
                    scopes="read tick",
                    group_id=2,
                )
            )
            db.commit()
        today_service.forget()
        chores = self.by_kind()["machma"]["chores"]
        self.assertEqual([task["mine"] for task in chores["due"]], [True, False])
        # What is somebody else's turn takes no room from the own tasks: eight of each
        others = [{**MACHMA_TODAY["due"][0], "id": 100 + n, "mine": False} for n in range(9)]
        own = [{**MACHMA_TODAY["due"][0], "id": 200 + n, "mine": True} for n in range(9)]
        self.apps.machma = {**MACHMA_TODAY, "due": [*others, *own]}
        today_service.forget()
        chores = self.by_kind()["machma"]["chores"]
        self.assertEqual([task["id"] for task in chores["due"]], [*range(100, 108), *range(200, 208)])
        self.assertEqual(chores["due_count"], 18 + MACHMA_TODAY["more"])

    def test_the_time_of_day_of_a_meal(self):
        meals = [
            {"slot": "Frühstück", "kind": "note", "title": "Müsli", "done": False, "daytime": "morning"},
            {"slot": "Jause", "kind": "note", "title": "Apfel", "done": False, "daytime": None},
            # A value a later kochma may add: no time of day here, not an error
            {"slot": "Nacht", "kind": "note", "title": "Tee", "done": False, "daytime": "night"},
        ]
        self.apps.kochma = {**KOCHMA_TODAY, "meals": meals}
        kitchen = self.by_kind()["kochma"]
        self.assertEqual(kitchen["status"], "ok")
        self.assertEqual([m["daytime"] for m in kitchen["kitchen"]["meals"]], ["morning", None, None])

    def evening(self, hour: int = 18) -> None:
        app.dependency_overrides[get_clock] = lambda: FixedClock(self.env.today, hour=hour)

    def test_before_the_evening_nobody_is_asked_about_tomorrow(self):
        body = self.today()
        self.assertIsNone(body["tomorrow"])
        self.assertEqual([s["tomorrow"] for s in body["sources"]], [None] * 4)
        self.assertEqual([r.url.query for r in self.apps.requests], [b""] * 4)

    def test_in_the_evening_tomorrow_comes_from_the_apps_that_know_it(self):
        self.evening()
        self.apps.kochma_tomorrow = {
            "day": "2026-11-25",
            "meals": [
                {
                    "slot": "Abend",
                    "kind": "recipe",
                    "title": "Gulasch",
                    "recipe_id": 12,
                    "done": False,
                    "daytime": "evening",
                }
            ],
            "shopping": [],
            "expiring": [],
        }
        self.apps.machma_tomorrow = {
            "date": "2026-11-25",
            "due": [
                {
                    "id": 50,
                    "title": "Biomüll",
                    "list": "Wohnung",
                    "due_on": "2026-11-25",
                    "overdue_days": 0,
                    "turn_name": None,
                }
            ],
            "more": 0,
            "done": 0,
        }
        body = self.today()
        self.assertEqual((body["date"], body["tomorrow"]), ("2026-11-24", "2026-11-25"))
        sources = {s["kind"]: s for s in body["sources"]}
        meals = sources["kochma"]["tomorrow"]["meals"]
        self.assertEqual(
            [(m["title"], m["path"], m["daytime"]) for m in meals], [("Gulasch", "/g/4/recipes/12", "evening")]
        )
        chores = sources["machma"]["tomorrow"]
        self.assertEqual(
            (chores["chores"][0]["title"], chores["chores"][0]["path"], chores["chores_count"]),
            ("Biomüll", "/g/2/tasks/50", 1),
        )
        # Today stays what it was; pomale has no tomorrow, fahrma's day reaches there already
        self.assertEqual(sources["kochma"]["kitchen"]["meals"][0]["title"], "Linsencurry")
        self.assertEqual((sources["pomale"]["tomorrow"], sources["fahrma"]["tomorrow"]), (None, None))
        asked = sorted((r.url.host, r.url.query.decode()) for r in self.apps.requests if r.url.query)
        self.assertEqual(asked, [("chores.internal", "date=2026-11-25"), ("kitchen.internal", "date=2026-11-25")])
        # Kept like the day itself: a second look asks nobody
        self.today()
        self.assertEqual(len(self.apps.requests), 6)

    def test_an_app_that_does_not_know_the_day_is_left_out_of_tomorrow(self):
        # kochma before 1.4.0 ignores ?date= and answers for today: that is not tomorrow
        self.evening(hour=23)
        body = self.today()
        self.assertEqual(body["tomorrow"], "2026-11-25")
        sources = {s["kind"]: s for s in body["sources"]}
        self.assertEqual([s["status"] for s in sources.values()], ["ok"] * 4)
        self.assertEqual((sources["kochma"]["tomorrow"], sources["machma"]["tomorrow"]), (None, None))

    def test_tomorrow_never_stands_beside_a_day_that_failed(self):
        self.evening()
        self.apps.kochma_tomorrow = {"day": "2026-11-25", "meals": [], "shopping": [], "expiring": []}
        self.apps.kochma_status = 500
        kochma = self.by_kind()["kochma"]
        self.assertEqual((kochma["status"], kochma["tomorrow"]), ("error", None))

    def test_the_evening_can_start_at_another_hour_or_never(self):
        self.evening(hour=17)
        self.assertIsNone(self.today()["tomorrow"])
        with mock.patch.dict("os.environ", {"TOMORROW_FROM_HOUR": "17"}):
            self.assertEqual(self.today()["tomorrow"], "2026-11-25")
        self.evening(hour=23)
        with mock.patch.dict("os.environ", {"TOMORROW_FROM_HOUR": "off"}):
            self.assertIsNone(self.today()["tomorrow"])

    def test_trying_again_asks_the_app_whose_answer_failed(self):
        self.apps.kochma_down = True
        self.assertEqual(self.by_kind()["kochma"]["reason"], "unreachable")
        self.apps.kochma_down = False
        # For a few seconds the kept error stays, unless the card asks again
        self.assertEqual(self.by_kind()["kochma"]["status"], "error")
        response = self.sam.get("/v1/today", params={"refresh": "true"})
        sources = {entry["kind"]: entry for entry in response.json()["sources"]}
        self.assertEqual(sources["kochma"]["status"], "ok")
        # What answered fine is not asked again
        self.assertEqual(self.apps.count("habits.internal"), 1)

    def test_trying_again_asks_about_tomorrow_again(self):
        self.evening()
        self.apps.kochma_tomorrow = {"day": "2026-11-25", "meals": [], "shopping": [], "expiring": []}
        self.apps.machma_tomorrow = {"date": "2026-11-25", "due": [], "more": 0, "done": 0}
        self.apps.kochma_down = True
        self.assertIsNone(self.by_kind()["kochma"]["tomorrow"])
        self.apps.kochma_down = False
        response = self.sam.get("/v1/today", params={"refresh": "true"})
        kochma = {entry["kind"]: entry for entry in response.json()["sources"]}["kochma"]
        self.assertEqual(kochma["status"], "ok")
        self.assertEqual(kochma["tomorrow"], {"meals": [], "chores": None, "chores_count": 0})
        # machma's tomorrow answered fine the first time and is not asked again
        asked = [r.url.query for r in self.apps.requests if r.url.host == "chores.internal" and r.url.query]
        self.assertEqual(len(asked), 1)

    def test_disabled_app_is_left_out(self):
        self.alex.patch(f"/v1/admin/apps/{self.kochma['id']}", json={"enabled": False})
        self.assertEqual([s["kind"] for s in self.today()["sources"]], ["pomale", "machma", "fahrma"])
        self.assertEqual(self.apps.count("kitchen.internal"), 0)

    def test_public_address_without_internal_one(self):
        self.alex.patch(f"/v1/admin/apps/{self.pomale['id']}", json={"internal_url": None})
        self.today()
        self.assertIn("https://habits.example.org/api/v1/today", [str(request.url) for request in self.apps.requests])

    def test_redirects_are_not_followed(self):
        async def redirect(request: httpx.Request) -> httpx.Response:
            self.apps.requests.append(request)
            return httpx.Response(302, headers={"Location": "https://elsewhere.example.org/steal"})

        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(redirect)
        sources = self.by_kind()
        self.assertEqual(sources["pomale"]["reason"], "invalid")
        self.assertEqual(
            {r.url.host for r in self.apps.requests},
            {"habits.internal", "kitchen.internal", "chores.internal", "car.internal"},
        )

    def test_language_goes_along(self):
        self.sam.patch("/v1/auth/me", json={"locale": "en"})
        self.today()
        self.assertEqual(self.apps.requests[0].headers["Accept-Language"], "en")

    def test_unreadable_key_after_a_new_secrets_key(self):
        with mock.patch.dict("os.environ", {"SECRETS_KEY": "b3RoZXIta2V5LW9mLTMyLWJ5dGVzLWZvci1mZXJuZXQ="}):
            sources = self.by_kind()
        self.assertEqual((sources["pomale"]["status"], sources["pomale"]["reason"]), ("error", "key_unreadable"))
        self.assertEqual(self.apps.count("habits.internal"), 0)


if __name__ == "__main__":
    unittest.main()
