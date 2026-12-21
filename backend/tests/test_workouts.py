"""All workouts of a person (GET /workouts): from rennma with their own key, nobody else's."""

import httpx
from fastapi.testclient import TestClient

from app.api.routers.today import get_transport
from app.main import app
from app.services import today_service
from tests.test_days import KEYS, SourceTestCase


class WorkoutsTests(SourceTestCase):
    def setUp(self):
        super().setUp()
        self.asked: list[httpx.Request] = []
        self.answer: httpx.Response | Exception = httpx.Response(200, json={"today": "2026-11-24", "workouts": []})
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.rennma)

    def rennma(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        if request.headers.get("Authorization") != f"Bearer {KEYS['rennma']}":
            return httpx.Response(401)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer

    def connect(self) -> dict:
        source = self.add(
            {
                "kind": "rennma",
                "name": "rennma",
                "public_url": "https://training.example.org",
                "internal_url": "http://rennma.internal",
            }
        )
        saved = self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": KEYS["rennma"]})
        self.assertEqual(saved.status_code, 200, saved.text)
        return source

    def read(self, client=None, **params) -> dict | None:
        response = (client or self.sam).get("/v1/workouts", params=params)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["source"]

    def error(self) -> str:
        today_service.forget()
        source = self.read()
        self.assertEqual((source["status"], source["workouts"]), ("error", []))
        return source["reason"]

    def test_without_the_app_there_is_none(self):
        self.assertIsNone(self.read())

    def test_all_of_them_oldest_first(self):
        self.connect()
        self.answer = httpx.Response(
            200,
            json={
                "today": "2026-11-24",
                "workouts": [
                    {
                        "id": 9,
                        "date": "2026-11-20",
                        "sport": "run",
                        "minutes": 42,
                        "km": 7.1,
                        "intensity": 2,
                        "load": 63,
                    },
                    {"id": 3, "date": "2021-05-01", "sport": "curling", "minutes": 90, "km": None, "place": "secret"},
                ],
            },
        )
        source = self.read()
        self.assertEqual((source["status"], source["path"]), ("ok", "/activities/{id}"))
        nothing = {"km": None, "intensity": None, "load": None}
        self.assertEqual(
            source["workouts"],
            [
                {"id": 3, "date": "2021-05-01", "sport": "other", "minutes": 90, **nothing},
                {"id": 9, "date": "2026-11-20", "sport": "run", "minutes": 42, "km": 7.1, "intensity": 2, "load": 63},
            ],
        )
        self.assertEqual(self.asked[0].url.path, "/api/v1/overview/workouts")
        self.read()
        self.assertEqual(len(self.asked), 1, "kept for a minute")

    def test_two_of_one_day_keep_the_order_of_the_app(self):
        self.connect()
        day = {"date": "2026-11-20", "sport": "run", "minutes": 30}
        workouts = [{"id": 9, **day}, {"id": 4, **day}, {"id": 7, **day, "date": "2026-11-19"}]
        self.answer = httpx.Response(200, json={"today": "2026-11-24", "workouts": workouts})
        self.assertEqual([workout["id"] for workout in self.read()["workouts"]], [7, 9, 4])

    def test_nobody_sees_anothers(self):
        self.connect()
        self.read()
        source = self.read(self.alex)
        self.assertEqual((source["status"], source["reason"], source["workouts"]), ("unconfigured", "no_key", []))
        self.assertEqual(len(self.asked), 1)
        self.assertEqual(TestClient(app).get("/v1/workouts").status_code, 401)

    def test_five_years_at_once(self):
        self.connect()
        many = [
            {"id": i, "date": "2025-01-01", "sport": "bike", "minutes": 60, "km": 25.5, "intensity": 1, "load": 60}
            for i in range(1, 7001)
        ]
        self.answer = httpx.Response(200, json={"today": "2026-11-24", "workouts": many})
        self.assertEqual(len(self.read()["workouts"]), 7000)

    def test_an_answer_that_does_not_fit(self):
        source = self.connect()
        self.answer = httpx.Response(404, json={"detail": "Not Found"})
        self.assertEqual(self.error(), "too_old")
        self.assertEqual(self.read()["needs_version"], "0.1.0-rc.2")
        self.answer = httpx.Response(200, json={"workouts": [{"id": 1}]})
        self.assertEqual(self.error(), "invalid")
        self.answer = httpx.Response(500)
        self.assertEqual(self.error(), "unreachable")
        self.answer = httpx.ReadTimeout("slow")
        self.assertEqual(self.error(), "timeout")
        # "Try again" asks again, not the copy of the last answer
        self.answer = httpx.Response(200, json={"workouts": []})
        self.assertEqual(self.read()["status"], "error")
        self.assertEqual(self.read(refresh="true")["status"], "ok")
        self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": "ak_another-key-000"})
        self.assertEqual(self.error(), "unauthorized")
