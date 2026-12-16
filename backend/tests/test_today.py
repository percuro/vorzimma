"""Today from the apps: each app is read with its key; one that fails never hides the others."""

import asyncio
import json
import unittest
from unittest import mock

import httpx

from app.api.routers.today import get_transport
from app.main import app
from app.services import today_service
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
SAM_KEY = "pm_sams-very-own-key-1234"
HOUSEHOLD_KEY = "ak_household-key-5678"


class FakeApps:
    """pomale at habits.internal, kochma at kitchen.internal; each checks its key."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.pomale: object = POMALE_TODAY
        self.kochma: object = KOCHMA_TODAY
        self.pomale_status = 200
        self.kochma_status = 200
        self.kochma_delay = 0.0
        self.kochma_down = False

    async def __call__(self, request: httpx.Request) -> httpx.Response:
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
            return self._answer(self.kochma_status, self.kochma)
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
            "/v1/admin/apps", json={"kind": "machma", "name": "machma", "public_url": "https://chores.example.org"}
        ).json()
        self.alex.put(f"/v1/admin/apps/{self.kochma['id']}/key", json={"key": HOUSEHOLD_KEY})
        self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": SAM_KEY})

    def today(self, client=None) -> dict:
        response = (client or self.sam).get("/v1/today")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def by_kind(self, client=None) -> dict[str, dict]:
        return {entry["kind"]: entry for entry in self.today(client)["sources"]}

    def test_needs_a_session(self):
        self.assertEqual(self.env.client(None).get("/v1/today").status_code, 401)

    def test_everything_in_order(self):
        body = self.today()
        self.assertEqual(body["date"], "2026-11-24")
        self.assertEqual([s["name"] for s in body["sources"]], ["pomale", "kochma", "machma"])
        sources = {s["kind"]: s for s in body["sources"]}
        habits = sources["pomale"]["habits"]
        self.assertEqual(sources["pomale"]["status"], "ok")
        self.assertEqual((habits["due"], habits["done"], habits["open_count"]), (3, 1, 2))
        self.assertEqual(habits["open"][1], {"name": "Wasser", "progress": "3 von 8 Gläsern"})
        self.assertEqual(habits["message"], POMALE_TODAY["message"])
        kitchen = sources["kochma"]["kitchen"]
        self.assertEqual([m["title"] for m in kitchen["meals"]], ["Linsencurry", "Linsencurry"])
        self.assertEqual((kitchen["shopping_count"], len(kitchen["shopping"])), (10, 8))
        # What runs out first comes first
        self.assertEqual([e["name"] for e in kitchen["expiring"]], ["Linsencurry", "Joghurt"])
        self.assertEqual((sources["machma"]["status"], sources["machma"]["reason"]), ("unconfigured", "no_data"))
        self.assertEqual(sources["machma"]["public_url"], "https://chores.example.org")

    def test_keys_go_to_their_own_app_only(self):
        self.today()
        sent = {(r.url.host, r.headers["Authorization"]) for r in self.apps.requests}
        self.assertEqual(
            sent, {("habits.internal", f"Bearer {SAM_KEY}"), ("kitchen.internal", f"Bearer {HOUSEHOLD_KEY}")}
        )
        self.assertNotIn(SAM_KEY, json.dumps(self.today()))
        self.assertNotIn(HOUSEHOLD_KEY, json.dumps(self.today()))

    def test_person_without_a_key(self):
        sources = self.by_kind(self.alex)
        self.assertEqual((sources["pomale"]["status"], sources["pomale"]["reason"]), ("unconfigured", "no_key"))
        # The household's key serves everybody
        self.assertEqual(sources["kochma"]["status"], "ok")
        self.assertEqual(self.apps.count("habits.internal"), 0)

    def test_household_key_or_number_missing(self):
        self.alex.delete(f"/v1/admin/apps/{self.kochma['id']}/key")
        self.assertEqual(self.by_kind()["kochma"]["reason"], "no_household_key")
        self.alex.put(f"/v1/admin/apps/{self.kochma['id']}/key", json={"key": HOUSEHOLD_KEY})
        self.alex.patch(f"/v1/admin/apps/{self.kochma['id']}", json={"group_id": None})
        self.assertEqual(self.by_kind()["kochma"]["reason"], "no_group")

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
            self.assertEqual(self.by_kind()["pomale"]["open_url"], "https://habits.example.org")
            self.today()
            # Linked now: also an answer kept from before opens with ?via=provider
            link_to_provider(self.env, "sam")
            sources = self.by_kind()
        self.assertEqual(self.apps.count("habits.internal"), 1)
        self.assertEqual(sources["pomale"]["open_url"], "https://habits.example.org/?via=provider")
        self.assertEqual(sources["machma"]["open_url"], "https://chores.example.org/?via=provider")
        # Not marked: as before
        self.assertEqual(sources["kochma"]["open_url"], "https://kitchen.example.org")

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

    def test_disabled_app_is_left_out(self):
        self.alex.patch(f"/v1/admin/apps/{self.kochma['id']}", json={"enabled": False})
        self.assertEqual([s["kind"] for s in self.today()["sources"]], ["pomale", "machma"])
        self.assertEqual(self.apps.count("kitchen.internal"), 0)

    def test_public_address_without_internal_one(self):
        self.alex.patch(f"/v1/admin/apps/{self.pomale['id']}", json={"internal_url": None})
        self.today()
        self.assertEqual(str(self.apps.requests[0].url), "https://habits.example.org/api/v1/today")

    def test_redirects_are_not_followed(self):
        async def redirect(request: httpx.Request) -> httpx.Response:
            self.apps.requests.append(request)
            return httpx.Response(302, headers={"Location": "https://elsewhere.example.org/steal"})

        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(redirect)
        sources = self.by_kind()
        self.assertEqual(sources["pomale"]["reason"], "invalid")
        self.assertEqual({r.url.host for r in self.apps.requests}, {"habits.internal", "kitchen.internal"})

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
