"""Ticking off habits, chores and shopping: what reaches the apps, and what a refusal says here."""

import json
import unittest
from datetime import date

import httpx

from app.api.dependencies.clock import FixedClock, get_clock
from app.api.routers.today import get_transport
from app.main import app
from app.services import today_service
from tests.support import UsersSetupMixin

DAY = "2026-11-24"
KEY = "pm_sams-very-own-key-1234"
HOUSEHOLD_KEY = "ak_household-key-5678"
CHORES_KEY = "ak_chores-household-key-9012"


def habit(number: int, name: str, states: list[str], **more) -> dict:
    """The last seven days, today last."""
    days = [
        {"date": f"2026-11-{18 + index}", "state": state, "value": None, "target": None}
        for index, state in enumerate(states)
    ]
    if "amounts" in more:
        value, target = more.pop("amounts")
        days[-1] |= {"value": value, "target": target}
    return {"id": number, "name": name, "archived": False, "goal_type": "days", "unit": None, "days": days} | more


class Apps:
    """pomale and kochma that remember what was written, each with its own key."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.status = 204
        self.body: object = None
        self.fail: Exception | None = None
        self.done = 1
        self.people = [{"id": 7, "name": "Emma"}]
        self.open = [
            {"id": 1, "name": "Lesen", "state": "open", "goal_type": "days", "progress": None},
            {"id": 2, "name": "Wasser", "state": "partial", "goal_type": "quantity", "value": 3, "target": 8,
             "unit": "Gläser", "progress": "3 von 8 Gläsern"},
        ]  # fmt: skip
        self.habits: object = [
            habit(2, "Wasser", ["done"] * 6 + ["partial"], goal_type="quantity", unit="Gläser", amounts=(3, 8)),
            habit(3, "Dehnen", ["open", "paused", "not_planned", "done", "extra_done", "open", "done"]),
            habit(1, "Lesen", ["open"] * 7),
            habit(4, "Alt", ["done"] * 7, archived=True),
            habit(5, "Laufen", ["done"] * 6 + ["not_planned"]),
        ]

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path
        if request.method != "GET":
            if self.fail:
                raise self.fail
            return httpx.Response(self.status, json=self.body)
        if path == "/api/v1/today":
            return httpx.Response(
                200, json={"date": DAY, "due": 3, "done": self.done, "open": self.open, "message": "", "last_days": []}
            )
        if path == "/api/v1/days":
            return httpx.Response(200, json={"habits": self.habits}) if self.habits else httpx.Response(500)
        if path == "/api/v1/groups/4/today":
            shopping = [{"id": 31, "text": "Milch", "version": 1}, {"text": "Brot"}]
            return httpx.Response(200, json={"day": DAY, "meals": [], "shopping": shopping, "expiring": []})
        if path == "/api/v1/groups/2/today":
            task = {"id": 14, "title": "Bad", "list": "Wohnung", "due_on": "2026-11-22", "overdue_days": 2}
            day = {"date": DAY, "due": [task | {"turn_name": None}], "more": 0, "done": 0}
            return httpx.Response(200, json=day | ({"people": self.people} if self.people else {}))
        return httpx.Response(404, json={"detail": {"code": "not_found"}})

    @property
    def written(self) -> list[httpx.Request]:
        return [request for request in self.requests if request.method != "GET"]


class WriteTests(UsersSetupMixin, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.apps = Apps()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.apps)
        app.dependency_overrides[get_clock] = lambda: FixedClock(date(2026, 11, 24))
        self.pomale = self.add("pomale", "habits")
        self.kochma = self.add("kochma", "kitchen", group_id=4)
        self.machma = self.add("machma", "chores", group_id=2)
        self.alex.put(f"/v1/admin/apps/{self.kochma}/key", json={"key": HOUSEHOLD_KEY})
        self.alex.put(f"/v1/admin/apps/{self.machma}/key", json={"key": CHORES_KEY})
        self.sam.put(f"/v1/account/keys/{self.pomale}", json={"key": KEY})
        today_service.forget()

    def add(self, kind: str, host: str, **more) -> int:
        address = {"public_url": f"https://{host}.example.org", "internal_url": f"http://{host}.internal:8000"}
        response = self.alex.post("/v1/admin/apps", json={"kind": kind, "name": kind, **address, **more})
        return response.json()["id"]

    def sources(self, client=None) -> dict[str, dict]:
        return {entry["kind"]: entry for entry in (client or self.sam).get("/v1/today").json()["sources"]}

    def tick(self, habit_id: int = 1, client=None, **body) -> httpx.Response:
        body = {"date": DAY, "done": True} if not body else {"date": DAY, **body}
        return (client or self.sam).put(f"/v1/sources/{self.pomale}/habits/{habit_id}", json=body)

    # --- What is read for it ----------------------------------------------------------------------

    def test_every_habit_of_the_day_with_its_week(self):
        habits = self.sources()["pomale"]["habits"]
        self.assertEqual(habits["date"], DAY)
        # The archived one and the one not planned today are left out
        self.assertEqual([item["name"] for item in habits["items"]], ["Wasser", "Dehnen", "Lesen"])
        water, stretch, read = habits["items"]
        self.assertEqual((water["value"], water["target"], water["unit"]), (3, 8, "Gläser"))
        self.assertEqual(water["days"], [1, 1, 1, 1, 1, 1, 0.375])
        self.assertEqual((stretch["done"], stretch["days"]), (True, [0, None, None, 1, 1, 0, 1]))
        self.assertEqual((read["id"], read["done"], read["target"]), (1, False, None))
        asked = next(request for request in self.apps.requests if request.url.path == "/api/v1/days")
        self.assertEqual(dict(asked.url.params), {"from": "2026-11-17", "to": DAY})

    def test_a_limit_is_named_but_nothing_to_do(self):
        limit = habit(6, "Kaffee", ["done"] * 6 + ["open"], goal_type="quantity", unit="Tassen", amounts=(3, 2))
        limit["days"][-1]["at_most"] = True
        none = habit(7, "Süßes", ["done"] * 7, goal_type="quantity", amounts=(0, 0))
        none["days"][-1]["at_most"] = True
        off = habit(8, "Wein", ["not_planned"] * 7, goal_type="quantity", amounts=(0, 1))
        off["days"][-1]["at_most"] = True
        self.apps.habits += [limit, none, off]
        habits = self.sources()["pomale"]["habits"]
        self.assertEqual([item["name"] for item in habits["items"]], ["Wasser", "Dehnen", "Lesen"])
        self.assertEqual(
            [(item["name"], item["value"], item["target"], item["done"], item["at_most"]) for item in habits["limits"]],
            [("Kaffee", 3, 2, False, True), ("Süßes", 0, 0, True, True)],
        )

    def test_without_the_days_the_open_ones_stay(self):
        self.apps.habits = None
        pomale = self.sources()["pomale"]
        self.assertEqual(pomale["status"], "ok")
        self.assertEqual([(item["id"], item["days"]) for item in pomale["habits"]["items"]], [(1, []), (2, [])])

    def test_two_answers_that_disagree_the_first_counts(self):
        # Ticked off in pomale between the two questions
        self.apps.open = self.apps.open[:1]
        self.assertEqual([item["name"] for item in self.sources()["pomale"]["habits"]["items"]], ["Lesen"])

    def test_the_target_of_a_week_is_no_amount(self):
        self.apps.habits = [habit(1, "Laufen", ["open"] * 7, goal_type="weekly", amounts=(None, 3))]
        self.apps.open = [{"id": 1, "name": "Laufen", "state": "open", "goal_type": "weekly", "target": 3}]
        self.assertIsNone(self.sources()["pomale"]["habits"]["items"][0]["target"])

    def test_the_shopping_list_names_its_lines(self):
        shopping = self.sources()["kochma"]["kitchen"]["shopping"]
        self.assertEqual(shopping, [{"id": 31, "text": "Milch"}, {"id": None, "text": "Brot"}])

    # --- Writing ----------------------------------------------------------------------------------

    def test_a_habit_is_ticked_off_with_the_own_key(self):
        self.assertEqual(self.tick().status_code, 204)
        request = self.apps.written[0]
        self.assertEqual((request.method, request.url.host), ("PUT", "habits.internal"))
        self.assertEqual(request.url.path, f"/api/v1/habits/1/days/{DAY}")
        self.assertEqual(request.headers["Authorization"], f"Bearer {KEY}")
        self.assertEqual(json.loads(request.content), {"done": True})

    def test_an_amount_and_taking_back(self):
        self.assertEqual(self.tick(2, value=4).status_code, 204)
        self.assertEqual(self.tick(1, done=False).status_code, 204)
        self.assertEqual([json.loads(r.content) for r in self.apps.written], [{"value": 4}, {"done": False}])

    def test_the_shopping_list_is_everybodys(self):
        path = f"/v1/sources/{self.kochma}/shopping"
        self.assertEqual(self.sam.put(f"{path}/31", json={"checked": True}).status_code, 204)
        once = "browser-made-1"
        self.assertEqual(self.sam.post(path, json={"text": " 2 l Milch ", "once": once}).status_code, 204)
        ticked, added = self.apps.written
        self.assertEqual((ticked.method, ticked.url.path), ("PATCH", "/api/v1/groups/4/shopping/31"))
        self.assertEqual(json.loads(ticked.content), {"checked": True})
        self.assertEqual((added.method, added.url.path), ("POST", "/api/v1/groups/4/shopping"))
        self.assertEqual(json.loads(added.content), {"text": "2 l Milch"})
        self.assertEqual(added.headers["Idempotency-Key"], once)
        self.assertEqual(added.headers["Authorization"], f"Bearer {HOUSEHOLD_KEY}")

    def test_a_task_of_the_household_is_done_for_someone(self):
        chores = self.sources()["machma"]["chores"]
        self.assertEqual(chores["people"], [{"id": 7, "name": "Emma"}])
        self.assertEqual((chores["due"][0]["id"], chores["due"][0]["due_on"]), (14, "2026-11-22"))
        path = f"/v1/sources/{self.machma}/chores/14"
        for body in ({"done": True, "done_by": 7}, {"done": True}, {"done": False}):
            self.assertEqual(self.sam.put(path, json={"due_on": "2026-11-22", **body}).status_code, 204)
        address = "/api/v1/groups/2/tasks/14/ticks/2026-11-22"
        written = [(request.method, request.url.path, request.content) for request in self.apps.written]
        self.assertEqual([entry[:2] for entry in written], [("PUT", address), ("PUT", address), ("DELETE", address)])
        self.assertEqual([entry[2] and json.loads(entry[2]) for entry in written], [{"done_by": 7}, {}, b""])
        self.assertEqual(self.apps.written[0].headers["Authorization"], f"Bearer {CHORES_KEY}")

    def test_a_machma_without_people_cannot_be_ticked_off_from_here(self):
        self.apps.people = None
        self.assertIsNone(self.sources()["machma"]["chores"]["people"])

    def test_the_next_look_asks_the_app_again(self):
        self.assertEqual(self.sources()["pomale"]["habits"]["done"], 1)
        self.apps.done = 2
        self.assertEqual(self.sources()["pomale"]["habits"]["done"], 1)
        self.tick()
        self.assertEqual(self.sources()["pomale"]["habits"]["done"], 2)

    def test_an_answer_from_before_is_not_kept(self):
        cache = today_service.Cache()
        age = cache.age
        cache.forget(source_id=1)
        cache.put((1, 1), "old", True, age)
        self.assertIsNone(cache.get((1, 1)))
        cache.put((1, 1), "new", True, cache.age)
        self.assertEqual(cache.get((1, 1)), "new")

    # --- What can go wrong ------------------------------------------------------------------------

    def test_a_refusal_never_ends_the_session_here(self):
        for status, code in ((401, "app_key_refused"), (403, "app_key_read_only"), (409, "entry_changed"),
                             (404, "entry_changed")):  # fmt: skip
            self.apps.status, self.apps.body = status, {"detail": "secret words of the app"}
            response = self.tick()
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, code))
            self.assertNotIn("secret words", response.text)
        self.assertEqual(response.json()["detail"]["params"]["app"], "pomale")

    def test_no_answer(self):
        for fail in (httpx.ConnectError("refused at habits.internal"), httpx.ReadTimeout("slow")):
            self.apps.fail = fail
            response = self.tick()
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (502, "app_no_answer"))
            self.assertNotIn("habits.internal", response.text)
        self.apps.fail, self.apps.status = None, 302
        self.assertEqual(self.tick().status_code, 502)

    def test_only_what_can_be_written(self):
        # No key of their own, an app of another kind, no such app
        self.assertEqual(self.tick(client=self.alex).json()["detail"]["code"], "app_not_ready")
        wrong = self.sam.put(f"/v1/sources/{self.machma}/shopping/1", json={"checked": True})
        self.assertEqual(wrong.json()["detail"]["code"], "app_not_ready")
        crossed = self.sam.put(f"/v1/sources/{self.kochma}/habits/1", json={"date": DAY, "done": True})
        self.assertEqual(crossed.json()["detail"]["code"], "app_not_ready")
        missing = self.sam.put("/v1/sources/999/shopping/1", json={"checked": True})
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(self.apps.written, [])

    def test_input_is_checked(self):
        shopping = f"/v1/sources/{self.kochma}/shopping"
        for response in (
            self.tick(1, done=True, value=3),
            self.tick(1, value=-1),
            self.tick(0),
            self.sam.put(f"/v1/sources/{self.pomale}/habits/1", json={"done": True}),
            self.sam.put(f"/v1/sources/{self.pomale}/habits/1..2", json={"date": DAY, "done": True}),
            self.sam.post(shopping, json={"text": "   ", "once": "browser-made-1"}),
            self.sam.post(shopping, json={"text": "Milch", "once": "a b"}),
        ):
            self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(self.apps.written, [])

    def test_needs_a_session(self):
        self.assertEqual(self.tick(client=self.env.client(None)).status_code, 401)


if __name__ == "__main__":
    unittest.main()
