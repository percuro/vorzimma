"""The areas food, car, tasks, habits and money: what reaches the apps, who may, and what comes back."""

import json
from datetime import date

import httpx

from app.api.dependencies.clock import FixedClock, get_clock
from app.api.routers.today import get_transport
from app.main import app
from tests.test_connect import HOUSEHOLD_KEY, ConnectTestCase, FakeApp

ONCE = "a1b2c3d4-e5f6"
SCOPES = {
    "kochma": ["read", "shopping", "kitchen"],
    "fahrma": ["read", "drive"],
    "machma": ["read", "tick", "tasks"],
    "pomale": ["read", "checkin"],
    "teilma": ["balance", "expenses", "groups"],
}
SLOTS = [{"id": 1, "name": "Mittag"}, {"id": 2, "name": "Abend"}]
ENTRY = {
    "id": 5,
    "day": "2026-11-24",
    "slot_id": 2,
    "kind": "recipe",
    "title": "Linsencurry",
    "recipe": {"id": 9, "title": "Linsencurry", "servings": 4, "photo": "secret-photo"},
    "note": None,
    "servings": 2,
    "done": False,
    "version": 3,
}
TASK = {
    "id": 14,
    "list_id": 1,
    "title": "Bad putzen",
    "note": None,
    "rule": {"freq": "week", "interval": 1, "weekdays": [2], "base": "fixed"},
    "due_on": "2026-11-24",
    "stored_due_on": "2026-11-24",
    "assign_mode": "rotation",
    "assignee_id": 1,
    "rotation": [1, 2],
    "status": "today",
    "overdue_days": 0,
    "version": 6,
}


class Apps(FakeApp):
    """All apps behind one transport: `answers` by method and path, everything else is 404."""

    def __init__(self):
        super().__init__()
        self.answers: dict[tuple[str, str], object] = {}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        answer = self.answers.get((request.method, request.url.path))
        if answer is None:
            return super().__call__(request)
        self.requests.append(request)
        if isinstance(answer, Exception):
            raise answer
        status, body = answer if isinstance(answer, tuple) else (200, answer)
        return httpx.Response(status, json=body)


class AreasTestCase(ConnectTestCase):
    def setUp(self):
        super().setUp()
        self.app = Apps()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.app)
        app.dependency_overrides[get_clock] = lambda: FixedClock(date(2026, 11, 24))

    def connected(self, kind: str) -> int:
        source = self.kochma if kind == "kochma" else self.add(kind)
        self.app.answer = {"scopes": SCOPES[kind], "group_id": 9, "group_name": "WG"}
        self.connect(source)
        self.app.requests.clear()
        return source

    def ask(self, method: str, source: int, path: str, **more) -> httpx.Response:
        return self.sam.request(method, f"/v1/sources/{source}/{path}", **more)

    def assert_sent(self, method: str, path: str, body: dict | None = None, once: str | None = None):
        sent = self.app.asked(method, path)
        self.assertTrue(sent, [(request.method, request.url.path) for request in self.app.requests])
        if body is not None:
            self.assertEqual(json.loads(sent[-1].content), body)
        self.assertEqual(sent[-1].headers.get("Idempotency-Key"), once)

    def assert_code(self, response: httpx.Response, status: int, code: str):
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (status, code), response.text)


class WhoMayTests(AreasTestCase):
    def test_an_entered_key_looks_but_changes_nothing_new(self):
        self.app.answers = {
            ("GET", "/api/v1/groups/4/plan"): {
                "start": "2026-11-23",
                "today": "2026-11-24",
                "slots": [],
                "entries": [],
            },
            ("GET", "/api/v1/groups/4/shopping"): {"items": []},
        }
        self.alex.put(f"/v1/admin/apps/{self.kochma}/key", json={"key": HOUSEHOLD_KEY})
        self.assertEqual(self.ask("GET", self.kochma, "meals").status_code, 200)
        self.assertEqual(self.ask("GET", self.kochma, "shopping").status_code, 200)
        self.app.requests.clear()
        meal = {"day": "2026-11-24", "slot_id": 2, "recipe_id": 9, "servings": 2, "once": ONCE}
        for method, path, body in (
            ("GET", "recipes", None),
            ("POST", "meals", meal),
            ("PATCH", "meals/5", {"version": 3, "servings": 4}),
            ("POST", "meals/5/swap", meal),
            ("DELETE", "meals/5", None),
            ("PATCH", "shopping/8", {"version": 1, "text": "Milch"}),
            ("DELETE", "shopping/8", None),
        ):
            with self.subTest(path=path, method=method):
                self.assert_code(self.ask(method, self.kochma, path, json=body), 409, "app_not_connected")
        self.assertEqual(self.app.requests, [])

    def test_only_the_app_that_can_do_it(self):
        fahrma = self.connected("fahrma")
        self.assert_code(self.ask("GET", fahrma, "meals"), 409, "app_not_ready")
        self.assert_code(self.ask("GET", 999, "meals"), 404, "source_not_found")

    def test_what_somebody_connected_is_theirs_alone(self):
        fahrma = self.connected("fahrma")
        self.assert_code(self.alex.get(f"/v1/sources/{fahrma}/car"), 409, "app_not_connected")

    def test_nothing_without_a_login_or_the_right_origin(self):
        self.connected("kochma")
        self.sam.post("/v1/auth/logout")
        self.assertEqual(self.ask("GET", self.kochma, "meals").status_code, 401)
        self.assertIn(self.ask("DELETE", self.kochma, "meals/5").status_code, (401, 403))

    def test_a_calendar_before_the_app_is_in_nobodys_way(self):
        """Its place in the plan has no number of its own (app_call.find)."""
        more = {"kind": "calendar", "name": "Termine", "address": "https://calendar.example.org/a.ics"}
        calendar = self.alex.post("/v1/admin/apps", json=more)
        self.assertEqual(calendar.status_code, 201, calendar.text)
        order = [calendar.json()["id"], self.kochma]
        self.assertEqual(self.alex.put("/v1/admin/apps/order", json={"ids": order}).status_code, 200)
        self.connected("kochma")
        self.app.answers = {("DELETE", "/api/v1/groups/9/plan/entries/5"): (204, None)}
        self.assertEqual(self.ask("DELETE", self.kochma, "meals/5").status_code, 204)


class FoodTests(AreasTestCase):
    def setUp(self):
        super().setUp()
        self.connected("kochma")
        self.base = "/api/v1/groups/9"
        self.meal = {"day": "2026-11-25", "slot_id": 2, "recipe_id": 7, "servings": 2, "once": ONCE}
        self.sent = {"kind": "recipe", "day": "2026-11-25", "slot_id": 2, "recipe_id": 7, "servings": 2}

    def test_the_week_without_what_nobody_needs(self):
        self.app.answers = {
            ("GET", f"{self.base}/plan"): {
                "start": "2026-11-23",
                "today": "2026-11-24",
                "slots": SLOTS,
                "entries": [ENTRY | {"recipe": {"id": 7}, "path": "//evil.example"}],
            }
        }
        response = self.ask("GET", self.kochma, "meals?week=2026-11-24")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.app.requests[-1].url.params["week"], "2026-11-24")
        entry = response.json()["entries"][0]
        # The page of the recipe is built here, whatever the app says
        self.assertEqual((entry["title"], entry["path"]), ("Linsencurry", "/g/9/recipes/7"))
        self.assertNotIn("secret-photo", response.text)

    def test_an_answer_that_is_none(self):
        for answer in ({"entries": "?"}, [], (500, {}), httpx.ConnectError("refused by 10.0.0.1")):
            with self.subTest(answer=answer):
                self.app.answers = {("GET", f"{self.base}/plan"): answer}
                response = self.ask("GET", self.kochma, "meals")
                self.assert_code(response, 502, "app_no_answer")
                self.assertNotIn("10.0.0.1", response.text)

    def test_plan_change_and_cancel_a_meal(self):
        self.app.answers = {
            ("POST", f"{self.base}/plan/entries"): (201, ENTRY),
            ("PATCH", f"{self.base}/plan/entries/5"): ENTRY,
            ("DELETE", f"{self.base}/plan/entries/5"): (204, None),
        }
        self.assertEqual(self.ask("POST", self.kochma, "meals", json=self.meal).status_code, 204)
        self.assert_sent("POST", f"{self.base}/plan/entries", self.sent, once=ONCE)
        note = {"day": "2026-11-25", "slot_id": 2, "note": "Pizza holen", "once": ONCE}
        self.assertEqual(self.ask("POST", self.kochma, "meals", json=note).status_code, 204)
        self.assert_sent(
            "POST",
            f"{self.base}/plan/entries",
            {"kind": "note", "day": "2026-11-25", "slot_id": 2, "note": "Pizza holen"},
            once=ONCE,
        )
        move = {"day": "2026-11-26", "version": 3}
        self.assertEqual(self.ask("PATCH", self.kochma, "meals/5", json=move).status_code, 204)
        self.assert_sent("PATCH", f"{self.base}/plan/entries/5", move)
        self.assertEqual(self.ask("DELETE", self.kochma, "meals/5").status_code, 204)
        self.assert_sent("DELETE", f"{self.base}/plan/entries/5")

    def test_a_meal_is_a_recipe_or_a_word_not_both_and_not_neither(self):
        for more in ({"note": "Pizza"}, {"recipe_id": None}):
            self.assertEqual(self.ask("POST", self.kochma, "meals", json=self.meal | more).status_code, 422)
        self.assertEqual(self.app.requests, [])

    def test_swap_enters_the_new_meal_before_the_old_one_goes(self):
        self.app.answers = {
            ("POST", f"{self.base}/plan/entries"): (201, ENTRY),
            ("DELETE", f"{self.base}/plan/entries/5"): (204, None),
        }
        self.assertEqual(self.ask("POST", self.kochma, "meals/5/swap", json=self.meal).status_code, 204)
        self.assertEqual([request.method for request in self.app.requests], ["POST", "DELETE"])
        self.assert_sent("POST", f"{self.base}/plan/entries", self.sent, once=ONCE)
        # Once more after a lost answer: the old one is gone already
        self.app.answers[("DELETE", f"{self.base}/plan/entries/5")] = (404, {"detail": {"code": "entry_not_found"}})
        self.assertEqual(self.ask("POST", self.kochma, "meals/5/swap", json=self.meal).status_code, 204)

    def test_swap_keeps_the_old_meal_when_the_new_one_is_refused(self):
        self.app.answers = {("POST", f"{self.base}/plan/entries"): (404, {"detail": {"code": "recipe_not_found"}})}
        self.assert_code(self.ask("POST", self.kochma, "meals/5/swap", json=self.meal), 409, "entry_changed")
        self.assertEqual(self.app.asked("DELETE", f"{self.base}/plan/entries/5"), [])

    def test_swap_says_when_the_old_meal_has_to_stay(self):
        """Something is cooked ahead from it: then both stand there, and the page shows them."""
        self.app.answers = {
            ("POST", f"{self.base}/plan/entries"): (201, ENTRY),
            ("DELETE", f"{self.base}/plan/entries/5"): (409, {"detail": {"code": "prep_after_meal"}}),
        }
        self.assert_code(self.ask("POST", self.kochma, "meals/5/swap", json=self.meal), 409, "meal_cooked_ahead")

    def test_the_shopping_list(self):
        self.app.answers = {
            ("PATCH", f"{self.base}/shopping/8"): {"id": 8},
            ("DELETE", f"{self.base}/shopping/8"): (204, None),
        }
        line = {"text": "Hafermilch", "version": 2}
        self.assertEqual(self.ask("PATCH", self.kochma, "shopping/8", json=line).status_code, 204)
        self.assert_sent("PATCH", f"{self.base}/shopping/8", line)
        self.assertEqual(self.ask("DELETE", self.kochma, "shopping/8").status_code, 204)

    def test_the_recipes(self):
        self.app.answers = {("GET", f"{self.base}/recipes"): [{"id": 7, "title": "Suppe", "servings": 4, "steps": "…"}]}
        response = self.ask("GET", self.kochma, "recipes")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()[0]["title"], "Suppe")
        self.assertNotIn("steps", response.json()[0])


class CarTests(AreasTestCase):
    def setUp(self):
        super().setUp()
        self.fahrma = self.connected("fahrma")
        self.base = "/api/v1/groups/9"
        self.reservation = {
            "car_id": 1,
            "user_id": 3,
            "starts_at": "2026-11-25T08:00:00",
            "ends_at": "2026-11-25T12:00:00",
            "note": "Baumarkt",
        }

    def test_the_cars_with_the_reservations(self):
        self.app.answers = {
            ("GET", f"{self.base}/drive"): {
                "today": "2026-11-24",
                "cars": [{"id": 1, "name": "Polo", "last_km": 84210, "open_trip": None}],
                "people": [{"id": 3, "name": "Sam", "me": True}],
            },
            ("GET", f"{self.base}/reservations"): [],
        }
        response = self.ask("GET", self.fahrma, "car")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual((response.json()["cars"][0]["last_km"], response.json()["reservations"]), (84210, []))
        self.assertEqual(dict(self.app.requests[-1].url.params), {"from": "2026-11-24", "to": "2027-01-23"})

    def test_reserve_change_and_cancel(self):
        self.app.answers = {
            ("POST", f"{self.base}/reservations"): (201, {}),
            ("PUT", f"{self.base}/reservations/4"): {},
            ("DELETE", f"{self.base}/reservations/4"): (204, None),
        }
        self.assertEqual(self.ask("POST", self.fahrma, "reservations", json=self.reservation).status_code, 204)
        self.assert_sent("POST", f"{self.base}/reservations", self.reservation)
        self.assertEqual(self.ask("PUT", self.fahrma, "reservations/4", json=self.reservation).status_code, 204)
        self.assert_sent("PUT", f"{self.base}/reservations/4", self.reservation)
        self.assertEqual(self.ask("DELETE", self.fahrma, "reservations/4").status_code, 204)

    def test_what_fahrma_says_no_to_is_said_here_too(self):
        for theirs, ours in (("reservation_overlap", "car_taken"), ("invalid_local_time", "time_not_there")):
            self.app.answers = {("POST", f"{self.base}/reservations"): (409, {"detail": {"code": theirs}})}
            self.assert_code(self.ask("POST", self.fahrma, "reservations", json=self.reservation), 409, ours)
        self.app.answers = {("POST", f"{self.base}/reservations"): (403, {"detail": {"code": "token_missing_scope"}})}
        self.assert_code(self.ask("POST", self.fahrma, "reservations", json=self.reservation), 409, "app_key_read_only")

    def test_the_end_comes_after_the_start(self):
        wrong = self.reservation | {"ends_at": self.reservation["starts_at"]}
        self.assertEqual(self.ask("POST", self.fahrma, "reservations", json=wrong).status_code, 422)

    def test_a_trip_starts_and_ends(self):
        self.app.answers = {
            ("POST", f"{self.base}/trips"): (201, {}),
            ("POST", f"{self.base}/trips/12/finish"): {},
        }
        trip = {"car_id": 1, "date": "2026-11-24", "start_km": 84210, "people": [3, 4], "once": ONCE}
        self.assertEqual(self.ask("POST", self.fahrma, "trips", json=trip).status_code, 204)
        body = json.loads(self.app.requests[-1].content)
        self.assertEqual(body["shares"], [{"user_id": 3, "weight": 1}, {"user_id": 4, "weight": 1}])
        self.assertEqual((body["car_id"], body["date"], body["start_km"]), (1, "2026-11-24", 84210))
        self.assertEqual(self.app.requests[-1].headers["Idempotency-Key"], ONCE)
        end = {"end_km": 84260, "once": ONCE}
        self.assertEqual(self.ask("POST", self.fahrma, "trips/12/finish", json=end).status_code, 204)
        self.assert_sent("POST", f"{self.base}/trips/12/finish", {"end_km": 84260}, once=ONCE)


class TasksTests(AreasTestCase):
    def setUp(self):
        super().setUp()
        self.machma = self.connected("machma")
        self.base = "/api/v1/groups/9"

    def test_the_board_without_what_is_over(self):
        self.app.answers = {
            ("GET", f"{self.base}/board"): {
                "today": "2026-11-24",
                "lists": [
                    {"id": 1, "name": "Wohnung", "archived": False},
                    {"id": 2, "name": "Alt", "archived": True},
                ],
                "tasks": [
                    TASK,
                    TASK | {"id": 15, "status": "closed"},
                    TASK | {"id": 16, "list_id": 2},
                ],
                "recent": [{"task_title": "secret"}],
            },
            ("GET", f"{self.base}/today"): {"date": "2026-11-24", "due": [], "people": [{"id": 1, "name": "Emma"}]},
        }
        response = self.ask("GET", self.machma, "tasks")
        self.assertEqual(response.status_code, 200, response.text)
        read = response.json()
        self.assertEqual([(task["id"], task["path"]) for task in read["tasks"]], [(14, "/g/9/tasks/14")])
        self.assertEqual(([entry["id"] for entry in read["lists"]], read["people"]), ([1], [{"id": 1, "name": "Emma"}]))
        self.assertNotIn("secret", response.text)

    def test_new_tasks(self):
        self.app.answers = {("POST", f"{self.base}/tasks"): (201, {})}
        task = {"list_id": 1, "title": " Fenster ", "due_on": "2026-11-28", "once": ONCE}
        self.assertEqual(self.ask("POST", self.machma, "tasks", json=task).status_code, 204)
        self.assert_sent(
            "POST",
            f"{self.base}/tasks",
            {"list_id": 1, "title": "Fenster", "note": None, "due_on": "2026-11-28"},
            once=ONCE,
        )
        again = task | {"repeat": "week", "assignee_id": 1}
        self.assertEqual(self.ask("POST", self.machma, "tasks", json=again).status_code, 204)
        self.assert_sent(
            "POST",
            f"{self.base}/tasks",
            {
                "list_id": 1,
                "title": "Fenster",
                "note": None,
                "rule": {"freq": "week"},
                "anchor_on": "2026-11-28",
                "assign_mode": "person",
                "assignee_id": 1,
            },
            once=ONCE,
        )

    def test_put_off_and_hand_over(self):
        self.app.answers = {
            ("POST", f"{self.base}/tasks/14/postpone"): {},
            ("PATCH", f"{self.base}/tasks/14"): TASK,
        }
        later = {"version": 6, "due_on": "2026-11-26"}
        self.assertEqual(self.ask("POST", self.machma, "tasks/14/postpone", json=later).status_code, 204)
        self.assert_sent("POST", f"{self.base}/tasks/14/postpone", later)
        for asked, sent in (
            ({"assign_mode": "rotation", "user_id": 2}, {"next_user_id": 2}),
            ({"assign_mode": "person", "user_id": 2}, {"assign_mode": "person", "assignee_id": 2}),
            ({"assign_mode": "open", "user_id": 2}, {"assign_mode": "person", "assignee_id": 2}),
            ({"assign_mode": "person"}, {"assign_mode": "open"}),
        ):
            with self.subTest(asked=asked):
                response = self.ask("POST", self.machma, "tasks/14/hand-over", json={"version": 6} | asked)
                self.assertEqual(response.status_code, 204, response.text)
                self.assert_sent("PATCH", f"{self.base}/tasks/14", {"version": 6} | sent)
        response = self.ask("POST", self.machma, "tasks/14/hand-over", json={"version": 6, "assign_mode": "rotation"})
        self.assertEqual(response.status_code, 422)

    def test_tick_off_skip_and_take_back(self):
        logged = {"task": TASK, "completion": {"id": 77, "task_title": "Bad putzen"}}
        self.app.answers = {
            ("POST", f"{self.base}/tasks/14/done"): logged,
            ("POST", f"{self.base}/tasks/14/skip"): logged,
            ("POST", f"{self.base}/completions/77/undo"): {"task": TASK, "completion": None},
        }
        body = {"version": 6, "occurrence": "2026-11-24", "once": ONCE}
        done = self.ask("POST", self.machma, "tasks/14/done", json=body | {"done_by": 2})
        self.assertEqual((done.status_code, done.json()), (200, {"entry_id": 77}))
        self.assert_sent(
            "POST",
            f"{self.base}/tasks/14/done",
            {"version": 6, "occurrence": "2026-11-24", "done_by": 2},
            once=ONCE,
        )
        skipped = self.ask("POST", self.machma, "tasks/14/skip", json=body)
        self.assertEqual((skipped.status_code, skipped.json()), (200, {"entry_id": 77}))
        self.assertEqual(self.ask("POST", self.machma, "tasks/log/77/undo").status_code, 204)

    def test_changed_elsewhere(self):
        self.app.answers = {
            ("POST", f"{self.base}/tasks/14/postpone"): (409, {"detail": {"code": "changed_elsewhere"}})
        }
        later = {"version": 5, "due_on": "2026-11-26"}
        self.assert_code(self.ask("POST", self.machma, "tasks/14/postpone", json=later), 409, "entry_changed")


class HabitsTests(AreasTestCase):
    def test_past_days(self):
        pomale = self.connected("pomale")
        days = [{"date": f"2026-11-{day}", "state": "open", "value": None, "target": None} for day in range(17, 25)]
        habit = {"id": 1, "name": "Lesen", "goal_type": "days", "unit": None, "archived": False, "days": days}
        self.app.answers = {
            ("GET", "/api/v1/days"): {"today": "2026-11-24", "habits": [habit, habit | {"id": 2, "archived": True}]}
        }
        response = self.ask("GET", pomale, "habits?from=2026-11-18&to=2026-11-24")
        self.assertEqual(response.status_code, 200, response.text)
        [read] = response.json()["habits"]
        self.assertEqual((read["id"], len(read["days"])), (1, 7))
        for wrong in ("from=2026-11-01&to=2026-11-24", "from=2026-11-24&to=2026-11-18"):
            self.assert_code(self.ask("GET", pomale, f"habits?{wrong}"), 422, "range_too_long")


class MoneyTests(AreasTestCase):
    def test_groups_and_an_expense(self):
        teilma = self.connected("teilma")
        person = {"user_id": 3, "display_name": "Sam", "me": True, "balance_cents": -1250}
        self.app.answers = {
            ("GET", "/api/v1/key/groups"): {
                "groups": [{"id": 2, "name": "WG", "currency": "EUR", "today": "2026-11-24", "people": [person]}],
                "people": [{"user_id": 4, "display_name": "Emma", "currency": "EUR", "cents": -1250, "group_ids": [2]}],
            },
            ("POST", "/api/v1/key/groups/2/expenses"): (201, {"id": 1}),
        }
        response = self.ask("GET", teilma, "shared")
        self.assertEqual(response.status_code, 200, response.text)
        [group] = response.json()["groups"]
        # A teilma before 1.0.0 does not say how the group shares: in equal parts then
        self.assertEqual((group["people"][0]["balance_cents"], group["usual_split"]), (-1250, False))
        expense = {
            "group_id": 2,
            "title": "Einkauf",
            "date": "2026-11-24",
            "amount_cents": 4210,
            "currency": "EUR",
            "payer_id": 3,
            "people": [3, 4],
            "once": ONCE,
        }
        self.assertEqual(self.ask("POST", teilma, "expenses", json=expense).status_code, 204)
        body = json.loads(self.app.requests[-1].content)
        self.assertEqual((body["amount_cents"], body["people"], body["payer_id"]), (4210, [3, 4], 3))
        self.assertNotIn("group_id", body)
        self.assertEqual(self.app.requests[-1].headers["Idempotency-Key"], ONCE)
        self.assertEqual(self.ask("POST", teilma, "expenses", json=expense | {"amount_cents": 0}).status_code, 422)
        # As the group usually shares: teilma decides, so nobody is named
        usual = {key: value for key, value in expense.items() if key != "people"}
        self.assertEqual(self.ask("POST", teilma, "expenses", json=usual).status_code, 204)
        self.assertNotIn("people", json.loads(self.app.requests[-1].content))
