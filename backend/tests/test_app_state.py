"""The state of the apps in the administration: reachable or not, the version, and the warning
for an app that is too old to log in through the same provider."""

import asyncio
import unittest
from unittest import mock

import httpx

from app.api.routers.today import get_transport
from app.main import app
from app.services import app_state
from app.services.source_kinds import KINDS
from tests.support import UsersSetupMixin


def app_body(kind: str, host: str, **fields) -> dict:
    body = {"kind": kind, "name": kind, "public_url": f"https://{host}.example.org", **fields}
    if "internal_url" not in fields:
        body["internal_url"] = f"http://{host}.internal:8000"
    if KINDS[kind].needs_group:
        body.setdefault("group_id", 1)
    return body


class FakeHealth:
    """Each host answers its health check as set here: a version, or what goes wrong."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.answers: dict[str, object] = {}
        self.delay: dict[str, float] = {}

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        host = request.url.host
        if request.url.path != "/api/health":
            return httpx.Response(404)
        if host in self.delay:
            await asyncio.sleep(self.delay[host])
        answer = self.answers.get(host)
        if answer is None:
            raise httpx.ConnectError("connection refused", request=request)
        if isinstance(answer, httpx.Response):
            return answer
        if isinstance(answer, str):
            return httpx.Response(200, json={"status": "ok", "version": answer})
        return httpx.Response(200, json=answer)

    def count(self, host: str) -> int:
        return sum(1 for request in self.requests if request.url.host == host)


class VersionTests(unittest.TestCase):
    def test_versions_in_order(self):
        versions = [
            "0.1.0-rc.1",
            "0.1.0-rc.2",
            "0.1.0-rc.10",
            "0.1.0",
            "0.13.0",
            "0.14.0",
            "1.1.0",
            "1.2",
            "1.2.1",
            "1.10.0",
        ]
        keys = [app_state.version_key(version) for version in versions]
        self.assertNotIn(None, keys)
        self.assertEqual(keys, sorted(keys))
        self.assertEqual(len(set(keys)), len(keys))
        self.assertEqual(app_state.version_key("v1.2.0"), app_state.version_key("1.2.0"))

    def test_older_only_when_both_are_understood(self):
        self.assertTrue(app_state.older("1.1.0", "1.2.0"))
        self.assertTrue(app_state.older("0.1.0-rc.1", "0.1.0-rc.2"))
        self.assertFalse(app_state.older("1.2.0", "1.2.0"))
        self.assertFalse(app_state.older("0.1.0-rc.3", "0.1.0-rc.2"))
        self.assertFalse(app_state.older("0.1.0", "0.1.0-rc.2"))
        # What is not a version is given the benefit of the doubt
        for unknown in (None, "", "dev", "main-3f2a9c1"):
            self.assertFalse(app_state.older(unknown, "1.2.0"), unknown)

    def test_every_kind_names_its_first_version_for_the_provider(self):
        for kind, entry in KINDS.items():
            if entry.feed:
                # A calendar is no app and logs nobody in
                continue
            self.assertIsNotNone(app_state.version_key(entry.via_provider_from or ""), kind)


class AppStateTests(UsersSetupMixin, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.health = FakeHealth()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.health)

    def add(self, kind: str, host: str, **fields) -> dict:
        response = self.alex.post("/v1/admin/apps", json=app_body(kind, host, **fields))
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def states(self) -> list[dict]:
        response = self.alex.get("/v1/admin/apps/state")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def state(self, source: dict) -> dict:
        return next(found for found in self.states() if found["id"] == source["id"])

    def test_only_admins(self):
        self.assertEqual(self.sam.get("/v1/admin/apps/state").status_code, 403)
        self.assertEqual(self.env.client(None).get("/v1/admin/apps/state").status_code, 401)
        self.assertEqual(self.states(), [])

    def test_reachable_with_its_version_in_the_order_of_the_apps(self):
        pomale = self.add("pomale", "habits")
        kochma = self.add("kochma", "kitchen", enabled=False)
        self.health.answers = {"habits.internal": "1.1.0", "kitchen.internal": "1.2.0"}
        ok = {"reachable": True, "reason": None, "warning": None, "needs_version": None}
        self.assertEqual(
            self.states(),
            [{"id": pomale["id"], "version": "1.1.0", **ok}, {"id": kochma["id"], "version": "1.2.0", **ok}],
        )
        self.alex.put("/v1/admin/apps/order", json={"ids": [kochma["id"], pomale["id"]]})
        self.assertEqual([found["id"] for found in self.states()], [kochma["id"], pomale["id"]])
        # Asked at the internal address, without a key or a cookie
        [first, second] = self.health.requests
        self.assertEqual(
            {str(first.url), str(second.url)},
            {
                "http://habits.internal:8000/api/health",
                "http://kitchen.internal:8000/api/health",
            },
        )
        for request in self.health.requests:
            self.assertNotIn("authorization", request.headers)
            self.assertNotIn("cookie", request.headers)

    def test_the_public_address_without_an_internal_one(self):
        pomale = self.add("pomale", "habits", internal_url=None)
        self.health.answers = {"habits.example.org": "1.1.0"}
        self.assertEqual(self.state(pomale)["version"], "1.1.0")
        self.assertEqual(str(self.health.requests[0].url), "https://habits.example.org/api/health")

    def test_what_can_go_wrong(self):
        machma = self.add("machma", "chores")
        cases = [
            (None, "unreachable"),
            (httpx.Response(503, json={"detail": {"code": "database_unavailable"}}), "unreachable"),
            ({"status": "starting", "version": "1.0.0"}, "unreachable"),
            (httpx.Response(404), "invalid"),
            (httpx.Response(302, headers={"Location": "https://elsewhere.example.org/api/health"}), "invalid"),
            (httpx.Response(200, text="<html>Login</html>"), "invalid"),
            ({"version": "1.0.0"}, "invalid"),
            (["ok"], "invalid"),
            (httpx.Response(200, content=b"x" * (app_state.MAX_RESPONSE_BYTES + 1)), "invalid"),
        ]
        for answer, reason in cases:
            with self.subTest(answer=answer):
                app_state.forget()
                self.health.requests.clear()
                self.health.answers = {"chores.internal": answer}
                found = self.state(machma)
                self.assertEqual((found["reachable"], found["version"], found["reason"]), (False, None, reason))
                # A redirect is not followed
                self.assertEqual({request.url.host for request in self.health.requests}, {"chores.internal"})

    def test_a_slow_app_times_out_alone(self):
        fahrma = self.add("fahrma", "car")
        pomale = self.add("pomale", "habits")
        self.health.answers = {"car.internal": "0.14.0", "habits.internal": "1.1.0"}
        self.health.delay = {"car.internal": 1.0}
        with mock.patch.object(app_state, "TIMEOUT_SECONDS", 0.1):
            states = {found["id"]: found for found in self.states()}
        self.assertEqual((states[fahrma["id"]]["reachable"], states[fahrma["id"]]["reason"]), (False, "timeout"))
        self.assertTrue(states[pomale["id"]]["reachable"])

    def test_an_app_that_does_not_say_its_version(self):
        pomale = self.add("pomale", "habits", pass_login=True)
        self.health.answers = {"habits.internal": {"status": "ok"}}
        found = self.state(pomale)
        self.assertEqual((found["reachable"], found["version"], found["warning"]), (True, None, None))

    def test_too_old_to_log_in_through_the_same_provider(self):
        kochma = self.add("kochma", "kitchen", pass_login=True)
        machma = self.add("machma", "chores", pass_login=True)
        fahrma = self.add("fahrma", "car", pass_login=True)
        pomale = self.add("pomale", "habits")
        self.health.answers = {
            "kitchen.internal": "1.1.0",
            "chores.internal": "0.1.0-rc.1",
            "car.internal": "0.13.0",
            "habits.internal": "1.0.0",
        }
        states = {found["id"]: found for found in self.states()}
        self.assertEqual(
            (states[kochma["id"]]["warning"], states[kochma["id"]]["needs_version"]), ("pass_login_too_old", "1.2.0")
        )
        self.assertEqual(states[machma["id"]]["needs_version"], "0.1.0-rc.2")
        # New enough, and not marked: no warning
        self.assertEqual((states[fahrma["id"]]["warning"], states[fahrma["id"]]["needs_version"]), (None, None))
        self.assertEqual(states[pomale["id"]]["warning"], None)
        # Marked now: the answer kept from before is enough to warn
        self.alex.patch(f"/v1/admin/apps/{pomale['id']}", json={"pass_login": True})
        self.assertEqual(self.state(pomale)["needs_version"], "1.1.0")
        self.assertEqual(self.health.count("habits.internal"), 1)
        # Updated: after a minute the warning is gone
        self.health.answers["kitchen.internal"] = "1.2.0"
        with mock.patch.object(app_state.time, "monotonic", return_value=app_state.time.monotonic() + 61):
            self.assertEqual(self.state(kochma)["warning"], None)

    def test_answers_are_kept_a_minute_and_errors_shorter(self):
        pomale = self.add("pomale", "habits")
        kochma = self.add("kochma", "kitchen")
        self.health.answers = {"habits.internal": "1.1.0"}
        self.states()
        self.states()
        self.assertEqual((self.health.count("habits.internal"), self.health.count("kitchen.internal")), (1, 1))
        now = app_state.time.monotonic()
        with mock.patch.object(app_state.time, "monotonic", return_value=now + 16):
            self.states()
        self.assertEqual((self.health.count("habits.internal"), self.health.count("kitchen.internal")), (1, 2))
        with mock.patch.object(app_state.time, "monotonic", return_value=now + 61):
            self.states()
        self.assertEqual(self.health.count("habits.internal"), 2)
        # A new address is asked at once
        self.health.answers["kitchen2.internal"] = "1.2.0"
        self.alex.patch(f"/v1/admin/apps/{kochma['id']}", json={"internal_url": "http://kitchen2.internal:8000"})
        self.assertEqual(self.state(kochma)["version"], "1.2.0")
        del pomale

    def test_a_removed_app_is_gone(self):
        pomale = self.add("pomale", "habits")
        self.health.answers = {"habits.internal": "1.1.0"}
        self.assertEqual(len(self.states()), 1)
        self.assertEqual(self.alex.delete(f"/v1/admin/apps/{pomale['id']}").status_code, 204)
        self.assertEqual(self.states(), [])


if __name__ == "__main__":
    unittest.main()
