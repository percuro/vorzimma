"""The screen on the wall (/display): who sets it up, how one device gets in, what it shows and what
it never shows. The test day is Tuesday, 24 November 2026."""

import unittest
from datetime import timedelta

import httpx
from fastapi.testclient import TestClient

from app.api.routers.today import get_transport
from app.main import app
from app.models.display import Display
from app.models.user import User
from app.services import display_service, today_service
from app.services.auth_service import utcnow
from tests.support import HEADERS
from tests.test_calendar import ics
from tests.test_days import KEYS, Apps
from tests.test_sources import SourceTestCase, code

ADMIN = "/v1/admin/displays"
WALL = "/v1/display"


class DisplayTestCase(SourceTestCase):
    def setUp(self):
        super().setUp()
        self.device = self.a_device()

    def a_device(self) -> TestClient:
        """A browser nobody is logged in with."""
        client = TestClient(
            app,
            headers={**HEADERS, "user-agent": "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"},
        )
        self.addCleanup(client.close)
        return client

    def set_up(self, name: str = "Küche") -> dict:
        response = self.alex.post(ADMIN, json={"name": name})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def open(self, given: str, device: TestClient | None = None) -> httpx.Response:
        return (device or self.device).post(f"{WALL}/open", json={"code": given})

    def hang(self) -> dict:
        """A screen that is in."""
        made = self.set_up()
        self.assertEqual(self.open(made["code"]).status_code, 200)
        return made

    def change(self, model=Display, **values) -> None:
        db = self.env.SessionLocal()
        try:
            for row in db.query(model).filter_by(**values.pop("where", {})):
                for name, value in values.items():
                    setattr(row, name, value)
            db.commit()
        finally:
            db.close()

    def events(self) -> list[str]:
        return [entry["event"] for entry in self.alex.get("/v1/admin/security-log").json()["events"]]


class SetUpTests(DisplayTestCase):
    def test_only_admins(self):
        made = self.set_up()["display"]
        for response in (
            self.sam.get(ADMIN),
            self.sam.post(ADMIN, json={"name": "Flur"}),
            self.sam.post(f"{ADMIN}/{made['id']}/code"),
            self.sam.delete(f"{ADMIN}/{made['id']}"),
        ):
            self.assertEqual(code(response, 403), "instance_admin_only")
        self.assertEqual(self.device.get(ADMIN).status_code, 401)
        # A screen that is in can do no more than that either
        self.hang()
        for response in (self.device.get(ADMIN), self.device.get("/v1/today"), self.device.get("/v1/auth/me")):
            self.assertEqual(response.status_code, 401, response.text)

    def test_the_code_is_shown_once_and_kept_as_a_hash(self):
        made = self.set_up("  Küche   oben ")
        self.assertRegex(made["code"], r"^([2-9A-HJKMNP-TV-Z]{4}-){2}[2-9A-HJKMNP-TV-Z]{4}$")
        self.assertEqual(made["url"], f"http://localhost:5173/display#{made['code']}")
        shown = made["display"]
        self.assertEqual((shown["name"], shown["opened"], shown["active"]), ("Küche oben", False, True))
        self.assertEqual(shown["code_expires_at"], made["expires_at"])
        listed = self.alex.get(ADMIN)
        self.assertEqual([entry["name"] for entry in listed.json()], ["Küche oben"])
        self.assertNotIn(made["code"], listed.text)
        dump = self.dump()
        self.assertNotIn(made["code"], dump)
        self.assertNotIn(made["code"].replace("-", ""), dump)
        self.assertEqual(self.alex.post(ADMIN, json={"name": "  "}).status_code, 422)

    def test_a_limit_and_what_is_not_there(self):
        for number in range(display_service.MAX_DISPLAYS):
            self.set_up(f"Raum {number}")
        self.assertEqual(code(self.alex.post(ADMIN, json={"name": "Zu viel"}), 409), "displays_full")
        self.assertEqual(code(self.alex.post(f"{ADMIN}/999/code"), 404), "display_not_found")
        self.assertEqual(code(self.alex.delete(f"{ADMIN}/999"), 404), "display_not_found")


class DeviceTests(DisplayTestCase):
    def test_a_code_lets_one_device_in_once(self):
        made = self.set_up()
        response = self.open(made["code"])
        self.assertEqual((response.status_code, response.json()), (200, {"name": "Küche"}))
        cookie = response.headers["set-cookie"].lower()
        for part in ("app_display=", "httponly", "samesite=lax", "path=/", "max-age=34560000"):
            self.assertIn(part, cookie)
        self.assertNotIn(self.device.cookies["app_display"], self.dump())
        self.assertEqual(self.device.get(WALL).status_code, 200)

        other = self.a_device()
        self.assertEqual(code(self.open(made["code"], other), 404), "display_code_invalid")
        self.assertEqual(code(other.get(WALL), 401), "display_not_open")
        entry = self.alex.get(ADMIN).json()[0]
        self.assertTrue(entry["opened"])
        self.assertIn("Firefox", entry["device"])
        self.assertIsNone(entry["code_expires_at"])
        events = self.events()
        for event in ("admin.display_added", "display.opened"):
            self.assertIn(event, events)

    def test_a_code_may_be_typed_carelessly(self):
        made = self.set_up()
        typed = f" {made['code'].lower().replace('-', ' ')} "
        self.assertEqual(self.open(typed).status_code, 200)

    def test_a_code_ends_after_a_day(self):
        made = self.set_up()
        self.change(code_expires_at=utcnow() - timedelta(seconds=1))
        self.assertIsNone(self.alex.get(ADMIN).json()[0]["code_expires_at"])
        self.assertEqual(code(self.open(made["code"]), 404), "display_code_invalid")

    def test_guessing_is_stopped(self):
        made = self.set_up()
        for _ in range(10):
            self.assertEqual(self.open("2222-2222-2222").status_code, 404)
        self.assertEqual(self.open("2222-2222-2222").status_code, 429)
        # Not even with the right one, for a while
        self.assertEqual(self.open(made["code"]).status_code, 429)

    def test_no_code_without_the_header_of_the_page(self):
        made = self.set_up()
        foreign = TestClient(app, headers={"Origin": "https://elsewhere.example.org"})
        self.addCleanup(foreign.close)
        self.assertEqual(self.open(made["code"], foreign).status_code, 403)
        self.assertEqual(self.open(made["code"]).status_code, 200)

    def test_a_new_code_replaces_the_device_when_it_is_used(self):
        made = self.hang()
        renewed = self.alex.post(f"{ADMIN}/{made['display']['id']}/code")
        self.assertEqual(renewed.status_code, 200, renewed.text)
        self.assertTrue(renewed.json()["display"]["opened"])
        self.assertEqual(self.device.get(WALL).status_code, 200)
        other = self.a_device()
        self.assertEqual(self.open(renewed.json()["code"], other).status_code, 200)
        self.assertEqual(other.get(WALL).status_code, 200)
        self.assertEqual(code(self.device.get(WALL), 401), "display_not_open")
        self.assertIn("admin.display_code", self.events())

    def test_a_second_code_ends_the_first(self):
        made = self.set_up()
        renewed = self.alex.post(f"{ADMIN}/{made['display']['id']}/code").json()
        self.assertEqual(self.open(made["code"]).status_code, 404)
        self.assertEqual(self.open(renewed["code"]).status_code, 200)

    def test_removing_ends_it(self):
        made = self.hang()
        self.assertEqual(self.alex.delete(f"{ADMIN}/{made['display']['id']}").status_code, 204)
        self.assertEqual(code(self.device.get(WALL), 401), "display_not_open")
        self.assertEqual(self.alex.get(ADMIN).json(), [])
        self.assertIn("admin.display_removed", self.events())

    def test_it_ends_with_the_account_that_set_it_up(self):
        made = self.hang()
        renewed = self.alex.post(f"{ADMIN}/{made['display']['id']}/code").json()
        self.change(User, where={"username": "alex"}, is_active=False)
        self.assertEqual(code(self.device.get(WALL), 401), "display_not_open")
        self.assertEqual(code(self.open(renewed["code"], self.a_device()), 404), "display_code_invalid")

    def test_a_screen_nobody_saw_for_long_is_out(self):
        self.hang()
        self.change(last_seen_at=utcnow() - timedelta(days=89))
        renewed = self.device.get(WALL)
        self.assertEqual(renewed.status_code, 200)
        self.assertIn("app_display=", renewed.headers["set-cookie"])
        # Just seen: nothing is written and no cookie sent
        self.assertNotIn("set-cookie", self.device.get(WALL).headers)
        self.change(last_seen_at=utcnow() - timedelta(days=91))
        self.assertEqual(code(self.device.get(WALL), 401), "display_not_open")


class WallTests(DisplayTestCase):
    def setUp(self):
        super().setUp()
        self.apps = Apps()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.answer)
        self.feed = ics(
            "SUMMARY:Elternabend\nLOCATION:Schule\nDTSTART:20261124T180000Z\nDTEND:20261124T190000Z",
            "SUMMARY:Biomüll\nDTSTART;VALUE=DATE:20261124",
            "SUMMARY:Besuch\nDTSTART;VALUE=DATE:20261128\nDTEND;VALUE=DATE:20261202",
        )

    def answer(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == "calendar.internal":
            return httpx.Response(200, content=self.feed)
        return self.apps(request)

    def household(self, *kinds: str) -> None:
        for kind in kinds:
            if kind == "calendar":
                self.add({"kind": kind, "name": "Familie", "address": "https://calendar.internal/t0ken.ics"})
                continue
            data = {
                "kind": kind,
                "name": kind,
                "public_url": f"https://{kind}.example.org",
                "internal_url": f"http://{kind}.internal",
            }
            personal = kind in ("pomale", "rennma")
            source = self.add(data if personal else {**data, "group_id": 2})
            path = (
                f"/v1/admin/apps/{source['id']}/key"
                if kind in ("kochma", "machma")
                else f"/v1/account/keys/{source['id']}"
            )
            saved = self.alex.put(path, json={"key": KEYS[kind]})
            self.assertEqual(saved.status_code, 200, saved.text)

    def wall(self) -> dict:
        response = self.device.get(WALL)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_seven_days_of_meals_tasks_and_appointments(self):
        self.household("kochma", "machma", "calendar")
        self.hang()
        wall = self.wall()
        self.assertEqual((wall["name"], wall["date"], wall["timezone"]), ("Küche", "2026-11-24", "UTC"))
        self.assertEqual([day["day"] for day in wall["days"]][::6], ["2026-11-24", "2026-11-30"])
        self.assertEqual(len(wall["days"]), 7)
        today = wall["days"][0]
        self.assertEqual([(m["title"], m["daytime"]) for m in today["meals"]], [("Suppe", "evening")])
        self.assertEqual([(t["title"], t["overdue_days"], t["name"]) for t in today["tasks"]], [("Fenster", 4, "Emma")])
        # Whole days first, then by the clock
        self.assertEqual(
            [(e["title"], e["starts_at"]) for e in today["events"]],
            [("Biomüll", None), ("Elternabend", "2026-11-24T18:00:00")],
        )
        # Over several days: on each of them
        self.assertEqual(
            [day["day"] for day in wall["days"] if any(e["title"] == "Besuch" for e in day["events"])],
            ["2026-11-28", "2026-11-29", "2026-11-30"],
        )
        self.assertEqual((wall["has_meals"], wall["has_tasks"], wall["has_events"]), (True, True, True))
        self.assertEqual(wall["missing"], [])

    def test_what_belongs_to_one_person_is_not_even_asked_for(self):
        self.household("kochma", "machma", "fahrma", "pomale", "rennma", "calendar")
        self.apps.asked.clear()
        self.hang()
        text = self.device.get(WALL).text
        for kind in ("fahrma", "pomale", "rennma"):
            self.assertEqual(self.apps.of(kind), [], kind)
        # No address of an app, no way to an entry, no place, no account that set it up
        for hidden in ("example.org", "internal", "path", '"id"', "Schule", "Lesen", "Golf", "Alex", "ak_", "pm_"):
            self.assertNotIn(hidden, text)

    def test_an_app_that_does_not_answer_leaves_the_rest(self):
        self.household("kochma", "machma")
        self.hang()
        self.apps.status["machma"] = 503
        wall = self.wall()
        self.assertEqual(wall["days"][0]["meals"][0]["title"], "Suppe")
        self.assertEqual([entry["name"] for entry in wall["missing"]], ["machma"])
        self.assertIsNotNone(wall["missing"][0]["reason"])
        self.assertEqual((wall["has_tasks"], wall["has_events"]), (True, False))

    def test_without_an_app_there_is_nothing_but_the_days(self):
        self.hang()
        wall = self.wall()
        self.assertEqual((wall["has_meals"], wall["has_tasks"], wall["has_events"]), (False, False, False))
        self.assertTrue(all(day == {**day, "meals": [], "tasks": [], "events": []} for day in wall["days"]))

    def test_the_apps_are_asked_once_for_a_while(self):
        self.household("kochma")
        self.hang()
        today_service.forget()
        self.wall()
        asked = len(self.apps.of("kochma"))
        self.wall()
        self.assertEqual(len(self.apps.of("kochma")), asked)


if __name__ == "__main__":
    unittest.main()
