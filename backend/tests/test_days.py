"""Several days from the apps, for the week and the planner (GET /days). The test day is Tuesday,
24 November 2026; its week is 23 to 29 November."""

import json
import unittest

import httpx

from app.api.routers.today import get_transport
from app.main import app
from app.services import today_service
from tests.test_calendar import ics
from tests.test_sources import SourceTestCase, code

KEYS = {
    "kochma": "ak_household-key-5678",
    "machma": "ak_chores-household-key-9012",
    "fahrma": "ak_sams-car-key-3456",
    "pomale": "pm_sams-very-own-key-1234",
    "rennma": "ak_sams-training-key-78",
}
WEEK = {"from": "2026-11-23", "to": "2026-11-29"}


def meal(day: str, title: str, **more) -> dict:
    return {
        "day": day,
        "slot": "Abend",
        "kind": "recipe",
        "title": title,
        "recipe_id": 7,
        "servings": 4,
        "done": False,
        "daytime": "evening",
        **more,
    }


class Apps:
    """kochma, machma, fahrma, pomale and a calendar, each at <kind>.internal."""

    def __init__(self):
        self.asked: list[httpx.Request] = []
        self.status: dict[str, int] = {}
        self.answers: dict[str, dict] = {
            "kochma": {
                "meals": [
                    meal("2026-11-23", "Gulasch", done=True),
                    meal("2026-11-24", "Suppe", kind="note", recipe_id=None),
                ]
            },
            "machma": {
                "due": [
                    {
                        "day": "2026-11-24",
                        "id": 14,
                        "title": "Fenster",
                        "list": "Wohnung",
                        "due_on": "2026-11-20",
                        "overdue_days": 4,
                        "turn_name": "Emma",
                        "expected": False,
                    },
                    {
                        "day": "2026-11-29",
                        "id": 5,
                        "title": "Bad",
                        "list": "Wohnung",
                        "due_on": "2026-11-29",
                        "overdue_days": 0,
                        "turn_name": None,
                        "expected": True,
                    },
                ],
                "done": [{"day": "2026-11-23", "id": None, "title": "Müll", "name": "Alex"}],
            },
            "fahrma": {
                "reservations": [
                    {
                        "id": 31,
                        "car": "Golf",
                        "starts_at": "2026-11-24T14:00:00",
                        "ends_at": "2026-11-24T18:00:00",
                        "name": "Sam",
                        "mine": True,
                    }
                ],
                "trips": 3,
            },
            "pomale": {
                "habits": [
                    # A limit counts nowhere as due
                    {"name": "Kaffee", "days": [{"date": "2026-11-23", "state": "open", "at_most": True}]},
                    {
                        "name": "Lesen",
                        "days": [{"date": "2026-11-23", "state": "done"}, {"date": "2026-11-24", "state": "open"}],
                    },
                    {
                        "name": "Lauf",
                        "days": [
                            {"date": "2026-11-23", "state": "partial"},
                            {"date": "2026-11-24", "state": "not_planned"},
                        ],
                    },
                    {
                        "name": "Extra",
                        "days": [
                            {"date": "2026-11-23", "state": "extra_done"},
                            {"date": "2026-11-24", "state": "something new"},
                            {"date": "2026-11-25", "state": "future"},
                        ],
                    },
                ]
            },
        }

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        kind = request.url.host.removesuffix(".internal")
        if kind == "calendar":
            return httpx.Response(200, content=ics("SUMMARY:Biomüll\nDTSTART;VALUE=DATE:20261124\nRRULE:FREQ=WEEKLY"))
        if request.headers.get("Authorization") != f"Bearer {KEYS[kind]}":
            return httpx.Response(401)
        personal = {"pomale": "/api/v1/days", "rennma": "/api/v1/overview/days"}
        path = personal.get(kind, "/api/v1/groups/2/days")
        if self.status.get(kind) == 404 or request.url.path != path:
            # What the web server of an older version answers; the app's own 404 has a code
            return httpx.Response(404, json={"detail": "Not Found"})
        if self.status.get(kind) == 4040:
            return httpx.Response(404, json={"detail": {"code": "group_not_found", "params": {}, "message": "no"}})
        if kind in self.status:
            return httpx.Response(self.status[kind])
        days = {"today": "2026-11-24", "start": request.url.params["from"], "end": request.url.params["to"]}
        return httpx.Response(200, json={**days, **self.answers[kind]})

    def of(self, kind: str) -> list[httpx.Request]:
        return [request for request in self.asked if request.url.host == f"{kind}.internal"]


class DaysTests(SourceTestCase):
    def setUp(self):
        super().setUp()
        self.apps = Apps()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.apps)
        for kind in ("kochma", "machma", "fahrma", "pomale"):
            data = {
                "kind": kind,
                "name": kind,
                "public_url": f"https://{kind}.example.org",
                "internal_url": f"http://{kind}.internal",
            }
            source = self.add(data if kind == "pomale" else {**data, "group_id": 2})
            if kind in ("kochma", "machma"):
                saved = self.alex.put(f"/v1/admin/apps/{source['id']}/key", json={"key": KEYS[kind]})
            else:
                saved = self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": KEYS[kind]})
            self.assertEqual(saved.status_code, 200, saved.text)
        self.add({"kind": "calendar", "name": "Tour", "address": "https://calendar.internal/t0ken.ics"})

    def days(self, client=None, **params) -> dict:
        response = (client or self.sam).get("/v1/days", params=params or WEEK)
        self.assertEqual(response.status_code, 200, response.text)
        answer = response.json()
        return {**answer, "sources": {source["kind"]: source for source in answer["sources"]}}

    def test_a_week_from_every_app(self):
        week = self.days()
        self.assertEqual((week["date"], week["start"], week["end"]), ("2026-11-24", "2026-11-23", "2026-11-29"))
        sources = week["sources"]
        self.assertEqual({s["status"] for s in sources.values()}, {"ok"})
        self.assertEqual(
            [(m["day"], m["title"], m["done"], m["path"]) for m in sources["kochma"]["meals"]],
            [("2026-11-23", "Gulasch", True, "/g/2/recipes/7"), ("2026-11-24", "Suppe", False, None)],
        )
        self.assertEqual(
            [
                (t["day"], t["title"], t["done"], t["overdue_days"], t["name"], t["expected"], t["path"])
                for t in sources["machma"]["tasks"]
            ],
            [
                ("2026-11-23", "Müll", True, 0, "Alex", False, None),
                ("2026-11-24", "Fenster", False, 4, "Emma", False, "/g/2/tasks/14"),
                ("2026-11-29", "Bad", False, 0, None, True, "/g/2/tasks/5"),
            ],
        )
        self.assertEqual(sources["fahrma"]["trips"], 3)
        self.assertEqual(sources["fahrma"]["reservations"][0]["path"], "/g/2/reservation/31")
        # Due as pomale counts it: not what was done on top, was not planned, or a state it adds later
        self.assertEqual(
            sources["pomale"]["habits"],
            [{"date": "2026-11-23", "due": 2, "done": 1}, {"date": "2026-11-24", "due": 1, "done": 0}],
        )
        self.assertEqual([e["starts_on"] for e in sources["calendar"]["events"]], ["2026-11-24"])
        for request in self.apps.asked:
            if request.url.host != "calendar.internal":
                self.assertEqual(dict(request.url.params), WEEK)

    def test_the_training_of_a_week(self):
        run = {"id": 61, "sport": "run", "kind": "easy", "minutes": 45}
        self.apps.answers["rennma"] = {
            "days": [
                {
                    "date": "2026-11-23",
                    "planned": [{**run, "id": 60, "done": True}],
                    "done": [{"id": 511, "sport": "run", "minutes": 47, "meters": 8120.4}],
                },
                {
                    "date": "2026-11-26",
                    "planned": [{**run, "sport": "rowing", "kind": "new", "done": False}],
                    "done": [],
                },
            ]
        }
        data = {"kind": "rennma", "name": "rennma", "public_url": "https://training.example.org"}
        source = self.add({**data, "internal_url": "http://rennma.internal"})
        self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": KEYS["rennma"]})
        # What was planned and done stands once, as done; a sport and a kind it adds later break nothing
        self.assertEqual(
            [
                (s["day"], s["sport"], s["kind"], s["minutes"], s["meters"], s["done"], s["path"])
                for s in self.days()["sources"]["rennma"]["sessions"]
            ],
            [
                ("2026-11-23", "run", None, 47, 8120.4, True, "/activities/511"),
                ("2026-11-26", "other", None, 45, None, False, "/plan"),
            ],
        )

    def test_apps_that_only_speak_of_today_are_not_asked(self):
        data = {"kind": "leistma", "name": "leistma", "public_url": "https://money.example.org"}
        source = self.add({**data, "internal_url": "http://leistma.internal"})
        self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": "ak_sams-money-key-90"})
        data = {"kind": "teilma", "name": "teilma", "public_url": "https://split.example.org"}
        source = self.add({**data, "internal_url": "http://teilma.internal"})
        self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": "ak_sams-shared-key-91"})
        self.assertNotIn("leistma", self.days()["sources"])
        self.assertNotIn("teilma", self.days()["sources"])
        self.assertEqual(self.apps.of("leistma"), [])
        self.assertEqual(self.apps.of("teilma"), [])

    def test_a_month_leaves_the_habits_out(self):
        month = self.days(**{"from": "2026-11-01", "to": "2026-11-30"})
        self.assertNotIn("pomale", month["sources"])
        self.assertEqual(self.apps.of("pomale"), [])
        self.assertEqual([e["starts_on"] for e in month["sources"]["calendar"]["events"]], ["2026-11-24"])

    def test_an_app_that_does_not_know_days_yet_says_which_version_does(self):
        self.apps.status = {"kochma": 404, "machma": 500, "fahrma": 401}
        sources = self.days()["sources"]
        self.assertEqual(
            {kind: (s["status"], s["reason"], s["needs_version"]) for kind, s in sources.items()},
            {
                "kochma": ("error", "too_old", "1.5.0"),
                "machma": ("error", "unreachable", None),
                "fahrma": ("error", "unauthorized", None),
                "pomale": ("ok", None, None),
                "calendar": ("ok", None, None),
            },
        )

    def test_a_household_the_app_does_not_know_is_not_an_old_app(self):
        self.apps.status = {"kochma": 4040}
        self.assertEqual(self.days()["sources"]["kochma"]["reason"], "invalid")

    def test_a_person_without_a_key_and_an_answer_that_makes_no_sense(self):
        self.apps.answers["kochma"] = {"meals": [{"day": "someday"}]}
        self.apps.answers["machma"] = {"due": [], "done": [], "end": "2026-12-31"}
        sources = self.days(self.alex)["sources"]
        self.assertEqual((sources["pomale"]["status"], sources["pomale"]["reason"]), ("unconfigured", "no_key"))
        self.assertEqual((sources["kochma"]["reason"], sources["machma"]["reason"]), ("invalid", "invalid"))

    def test_kept_for_a_minute_per_person_and_range(self):
        self.days()
        self.days()
        self.assertEqual(len(self.apps.of("kochma")), 1)
        self.days(**{"from": "2026-11-30", "to": "2026-12-06"})
        self.days(self.alex)
        self.assertEqual(len(self.apps.of("kochma")), 3)
        # Only what failed is asked again, and a new key forgets what was kept
        self.apps.status = {"machma": 500}
        today_service.forget()
        self.days()
        self.apps.status = {}
        again = self.days(**WEEK, refresh="true")["sources"]
        self.assertEqual((again["machma"]["status"], len(self.apps.of("kochma"))), ("ok", 4))
        source_id = again["kochma"]["id"]
        self.alex.put(f"/v1/admin/apps/{source_id}/key", json={"key": "ak_a-wrong-key-0000"})
        self.assertEqual(self.days()["sources"]["kochma"]["reason"], "unauthorized")

    def test_the_range_has_limits(self):
        self.days(**{"from": "2026-11-24", "to": "2027-01-24"})
        for start, end in (
            ("2026-11-24", "2027-01-25"),
            ("2026-11-24", "2026-11-23"),
            ("2036-11-24", "2036-11-25"),
            ("0001-01-01", "0001-01-02"),
        ):
            response = self.sam.get("/v1/days", params={"from": start, "to": end})
            self.assertEqual(code(response, 422), "range_invalid")
        self.assertEqual(self.sam.get("/v1/days").status_code, 422)

    def test_no_key_and_no_address_in_the_answer(self):
        answer = json.dumps(self.days())
        for secret in (*KEYS.values(), "t0ken"):
            self.assertNotIn(secret, answer)


if __name__ == "__main__":
    unittest.main()
