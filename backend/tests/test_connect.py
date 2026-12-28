"""Connecting an app: the way there, the code, the key that comes of it, and taking it back."""

import base64
import hashlib
import json
import unittest
from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, urlsplit

import httpx

from app.api.routers.today import get_transport
from app.main import app
from app.models.source import SourceConnection, SourceKey
from app.services import connect_service
from app.services.auth_service import utcnow
from tests.support import OIDC_ENV, PASSWORD, UsersSetupMixin, link_to_provider

HOUSEHOLD_KEY = "ak_household-key-5678"
CODE = "one-time-code-1234567890"


class FakeApp:
    """The server side of an app that can be connected: hands out a key for the right secret, once."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.version = "99.0.0"
        self.challenge = ""
        self.keys: list[str] = []
        self.answer: dict = {"scopes": ["read", "shopping", "kitchen"], "group_id": 9, "group_name": "WG Süd"}
        self.withdraw = 204
        self.fail: Exception | None = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.fail:
            raise self.fail
        path = request.url.path
        if path == "/api/health":
            return httpx.Response(200, json={"status": "ok", "version": self.version})
        if path == "/api/v1/connect/token" and request.method == "POST":
            body = json.loads(request.content)
            digest = hashlib.sha256(body["code_verifier"].encode()).digest()
            if body["code"] != CODE or base64.urlsafe_b64encode(digest).rstrip(b"=").decode() != self.challenge:
                return httpx.Response(400, json={"detail": {"code": "connect_code_invalid"}})
            self.challenge = ""
            self.keys.append(f"ak_connected-key-{len(self.keys) + 1}")
            return httpx.Response(201, json={"token": self.keys[-1], "account": "Sam M.", **self.answer})
        if path == "/api/v1/connect/token":
            return httpx.Response(self.withdraw)
        if path.endswith("/today"):
            if request.headers["Authorization"].startswith("Bearer ak_gone"):
                return httpx.Response(401)
            return httpx.Response(200, json={"day": "2026-11-24", "meals": [], "shopping": [], "expiring": []})
        return httpx.Response(404, json={"detail": {"code": "not_found"}})

    def asked(self, method: str, path: str) -> list[httpx.Request]:
        return [request for request in self.requests if request.method == method and request.url.path == path]

    @property
    def withdrawn(self) -> list[str]:
        return [
            request.headers["Authorization"].removeprefix("Bearer ")
            for request in self.asked("DELETE", "/api/v1/connect/token")
        ]


class ConnectTestCase(UsersSetupMixin, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.app = FakeApp()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.app)
        self.kochma = self.add("kochma", group_id=4)

    def add(self, kind: str, **more) -> int:
        response = self.alex.post(
            "/v1/admin/apps",
            json={
                "kind": kind,
                "name": kind,
                "public_url": f"https://{kind}.example.org",
                "internal_url": f"http://{kind}.internal:8000",
                **more,
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["id"]

    def start(self, source: int | None = None, client=None) -> dict[str, str]:
        """Begin, and be the app's page: what it reads from the address."""
        response = (client or self.sam).post(f"/v1/account/keys/{source or self.kochma}/connect")
        self.assertEqual(response.status_code, 200, response.text)
        self.address = urlsplit(response.json()["url"])
        asked = {name: values[0] for name, values in parse_qs(self.address.fragment).items()}
        self.app.challenge = asked["code_challenge"]
        return asked

    def finish(self, state: str, client=None, code: str | None = CODE) -> httpx.Response:
        return (client or self.sam).post("/v1/account/keys/connected", json={"state": state, "code": code})

    def connect(self, source: int | None = None, client=None) -> dict:
        response = self.finish(self.start(source, client)["state"], client)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def rows(self, model) -> list:
        db = self.env.SessionLocal()
        try:
            return db.query(model).all()
        finally:
            db.close()

    def own(self, client=None, source: int | None = None) -> dict:
        listed = (client or self.sam).get("/v1/account/keys").json()
        return next(entry for entry in listed if entry["source_id"] == (source or self.kochma))


class ConnectTests(ConnectTestCase):
    def test_the_way_to_the_app(self):
        asked = self.start()
        self.assertEqual(self.address.netloc + self.address.path, "kochma.example.org/connect")
        # Nothing of it reaches a server's log: everything is behind the #
        self.assertEqual(self.address.query, "")
        self.assertEqual(asked["scopes"], "read,shopping,kitchen")
        self.assertRegex(asked["state"], r"^[A-Za-z0-9_-]{43}$")
        self.assertRegex(asked["code_challenge"], r"^[A-Za-z0-9_-]{43}$")
        # Neither the state nor the secret is kept as it is
        [row] = self.rows(SourceConnection)
        self.assertNotEqual(row.state_hash, asked["state"])
        self.assertTrue(row.verifier.startswith("gAAAA"), row.verifier)

    def test_through_the_provider_when_both_log_in_there(self):
        self.alex.patch(f"/v1/admin/apps/{self.kochma}", json={"pass_login": True})
        link_to_provider(self.env, "sam")
        with mock.patch.dict("os.environ", OIDC_ENV):
            self.start()
        self.assertEqual(self.address.query, "via=provider")

    def test_the_key_comes_from_server_to_server_and_never_reaches_the_browser(self):
        asked = self.start()
        response = self.finish(asked["state"])
        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotIn("ak_connected-key-1", response.text)
        [request] = self.app.asked("POST", "/api/v1/connect/token")
        self.assertEqual(request.url.host, "kochma.internal")
        read = response.json()
        self.assertEqual(
            (read["connected"], read["outdated"], read["hint"], read["group_name"], read["account_name"]),
            (True, False, "ey-1", "WG Süd", "Sam M."),
        )
        [row] = self.rows(SourceKey)
        self.assertNotIn("connected-key", row.secret)
        self.assertEqual(self.rows(SourceConnection), [])

    def test_read_with_the_own_key_and_the_chosen_household(self):
        self.alex.put(f"/v1/admin/apps/{self.kochma}/key", json={"key": HOUSEHOLD_KEY})
        self.connect()
        mine = self.sam.get("/v1/today").json()["sources"][0]
        self.assertEqual((mine["status"], mine["scopes"]), ("ok", ["read", "shopping", "kitchen"]))
        self.assertEqual(mine["open_url"], "https://kochma.example.org/g/9/plan")
        [request] = self.app.asked("GET", "/api/v1/groups/9/today")
        self.assertEqual(request.headers["Authorization"], "Bearer ak_connected-key-1")
        # Whoever has not connected still reads with the household's key
        theirs = self.alex.get("/v1/today").json()["sources"][0]
        self.assertEqual((theirs["status"], theirs["scopes"]), ("ok", None))
        [request] = self.app.asked("GET", "/api/v1/groups/4/today")
        self.assertEqual(request.headers["Authorization"], f"Bearer {HOUSEHOLD_KEY}")

    def test_no_key_and_no_household_needed_from_an_admin(self):
        fahrma = self.add("fahrma")
        self.assertEqual(self.sam.get("/v1/today").json()["sources"][1]["reason"], "no_group")
        self.app.answer |= {"scopes": ["read", "drive"]}
        self.connect(fahrma)
        self.sam.get("/v1/today")
        self.assertTrue(self.app.asked("GET", "/api/v1/groups/9/today"))
        self.assertEqual(self.own(source=fahrma)["open_url"], "https://fahrma.example.org/g/9")

    def test_a_refused_key_is_not_covered_up_by_the_households(self):
        self.alex.put(f"/v1/admin/apps/{self.kochma}/key", json={"key": HOUSEHOLD_KEY})
        self.connect()
        db = self.env.SessionLocal()
        try:
            db.query(SourceKey).one().secret = connect_service.secret_box.seal("ak_gone")
            db.commit()
        finally:
            db.close()
        entry = self.sam.get("/v1/today").json()["sources"][0]
        self.assertEqual((entry["status"], entry["reason"]), ("error", "unauthorized"))
        self.assertIsNotNone(entry["scopes"])
        # Sam's own key: Sam can connect again, no admin has to enter anything
        self.assertEqual(entry["key_holder"], "person")

    def test_the_households_key_stays_the_households(self):
        self.alex.put(f"/v1/admin/apps/{self.kochma}/key", json={"key": "ak_gone-long-ago"})
        entry = self.sam.get("/v1/today").json()["sources"][0]
        self.assertEqual((entry["reason"], entry["key_holder"]), ("unauthorized", "household"))

    def test_a_state_works_once(self):
        state = self.start()["state"]
        self.assertEqual(self.finish(state).status_code, 200)
        again = self.finish(state)
        self.assertEqual((again.status_code, again.json()["detail"]["code"]), (409, "connection_expired"))
        self.assertEqual(len(self.app.asked("POST", "/api/v1/connect/token")), 1)

    def test_a_state_works_only_for_who_began(self):
        """Nobody can be sent here with a code that connects somebody else's account."""
        state = self.start()["state"]
        other = self.finish(state, self.alex)
        self.assertEqual((other.status_code, other.json()["detail"]["code"]), (409, "connection_expired"))
        self.assertEqual(self.app.asked("POST", "/api/v1/connect/token"), [])
        # And it is still there for the right one
        self.assertEqual(self.finish(state).status_code, 200)

    def test_a_state_expires(self):
        state = self.start()["state"]
        with mock.patch.object(connect_service, "utcnow", return_value=utcnow() + timedelta(minutes=16)):
            self.assertEqual(self.finish(state).json()["detail"]["code"], "connection_expired")
        self.assertEqual(self.app.asked("POST", "/api/v1/connect/token"), [])

    def test_only_the_last_begun_counts(self):
        first = self.start()["state"]
        second = self.start()["state"]
        self.assertEqual(self.finish(first).status_code, 409)
        self.assertEqual(self.finish(second).status_code, 200)

    def test_not_confirmed(self):
        state = self.start()["state"]
        response = self.finish(state, code=None)
        self.assertEqual((response.status_code, response.json()), (200, None))
        self.assertEqual((self.rows(SourceConnection), self.rows(SourceKey)), ([], []))

    def test_a_code_the_app_does_not_know(self):
        state = self.start()["state"]
        response = self.finish(state, code="some-other-code-123456")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "connection_expired"))
        self.assertEqual(self.rows(SourceKey), [])

    def test_only_well_formed(self):
        for body in ({"state": "short", "code": CODE}, {"state": "x" * 43, "code": "with space in it 123"}, {}):
            self.assertEqual(self.sam.post("/v1/account/keys/connected", json=body).status_code, 422, body)

    def test_needs_a_session_and_the_header(self):
        anonymous = self.env.client(None)
        self.assertEqual(anonymous.post(f"/v1/account/keys/{self.kochma}/connect").status_code, 401)
        self.assertEqual(self.finish("x" * 43, anonymous).status_code, 401)
        response = self.sam.post(f"/v1/account/keys/{self.kochma}/connect", headers={"X-App-CSRF": ""})
        self.assertEqual(response.status_code, 403)

    def test_an_app_that_is_too_old_or_away(self):
        self.app.version = "1.7.0"
        response = self.sam.post(f"/v1/account/keys/{self.kochma}/connect")
        detail = response.json()["detail"]
        self.assertEqual((response.status_code, detail["code"]), (409, "app_too_old_to_connect"))
        self.assertEqual((detail["params"]["version"], detail["params"]["needs_version"]), ("1.7.0", "1.8.0"))
        # Updated a moment later: asked anew, not from memory
        self.app.version = "1.8.0"
        self.assertEqual(self.sam.post(f"/v1/account/keys/{self.kochma}/connect").status_code, 200)
        self.app.fail = httpx.ConnectError("down")
        response = self.sam.post(f"/v1/account/keys/{self.kochma}/connect")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (502, "app_no_answer"))

    def test_what_cannot_be_connected(self):
        calendar = self.alex.post(
            "/v1/admin/apps",
            json={"kind": "calendar", "name": "Termine", "address": "https://cal.example.org/a.ics"},
        ).json()["id"]
        self.assertEqual(self.sam.post(f"/v1/account/keys/{calendar}/connect").status_code, 409)
        self.assertEqual(self.sam.post("/v1/account/keys/999/connect").status_code, 404)
        self.alex.patch(f"/v1/admin/apps/{self.kochma}", json={"enabled": False})
        self.assertEqual(self.sam.post(f"/v1/account/keys/{self.kochma}/connect").status_code, 404)

    def test_an_answer_that_makes_no_sense(self):
        for answer in ({"scopes": ["admin"], "group_id": 9}, {"scopes": ["read"], "group_id": None}):
            self.app.answer = answer
            response = self.finish(self.start()["state"])
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (502, "app_no_answer"))
        # The keys nobody will use are given back
        self.assertEqual(self.app.withdrawn, self.app.keys)
        self.app.answer = {"scopes": "read", "group_id": 9}
        self.assertEqual(self.finish(self.start()["state"]).status_code, 502)
        self.assertEqual(self.rows(SourceKey), [])

    def test_more_than_asked_for_is_left_aside(self):
        self.app.answer["scopes"] = ["read", "shopping", "everything"]
        read = self.connect()
        [row] = self.rows(SourceKey)
        self.assertEqual(row.scopes, "read shopping")
        self.assertTrue(read["outdated"])

    def test_security_log(self):
        self.connect()
        self.sam.delete(f"/v1/account/keys/{self.kochma}")
        events = [event["event"] for event in self.sam.get("/v1/account/security-log").json()["events"]]
        self.assertEqual(events[:2], ["account.app_disconnected", "account.app_connected"])


class DisconnectTests(ConnectTestCase):
    def test_withdrawn_in_the_app_as_well(self):
        self.connect()
        response = self.sam.delete(f"/v1/account/keys/{self.kochma}")
        self.assertEqual((response.status_code, response.json()), (200, {"in_app": "withdrawn"}))
        self.assertEqual(self.app.withdrawn, ["ak_connected-key-1"])
        self.assertFalse(self.own()["connected"])

    def test_gone_there_already_is_fine(self):
        self.connect()
        self.app.withdraw = 401
        self.assertEqual(self.sam.delete(f"/v1/account/keys/{self.kochma}").json(), {"in_app": "withdrawn"})

    def test_forgotten_here_even_when_the_app_is_away(self):
        self.connect()
        self.app.fail = httpx.ConnectError("down")
        self.assertEqual(self.sam.delete(f"/v1/account/keys/{self.kochma}").json(), {"in_app": "unreachable"})
        self.assertEqual(self.rows(SourceKey), [])

    def test_a_key_entered_by_hand_stays_in_the_app(self):
        pomale = self.add("pomale")
        self.sam.put(f"/v1/account/keys/{pomale}", json={"key": "pm_made-by-hand"})
        self.assertEqual(self.sam.delete(f"/v1/account/keys/{pomale}").json(), {"in_app": "kept"})
        self.assertEqual(self.app.withdrawn, [])

    def test_connecting_again_withdraws_the_key_before(self):
        self.connect()
        self.connect()
        self.assertEqual(self.app.withdrawn, ["ak_connected-key-1"])
        self.assertEqual(len(self.rows(SourceKey)), 1)

    def test_connecting_leaves_a_key_made_by_hand_alone(self):
        pomale = self.add("pomale")
        self.sam.put(f"/v1/account/keys/{pomale}", json={"key": "pm_made-by-hand"})
        self.app.answer = {"scopes": ["read", "checkin"]}
        read = self.connect(pomale)
        self.assertEqual((read["connected"], read["group_name"]), (True, None))
        self.assertEqual(self.app.withdrawn, [])

    def test_a_key_by_hand_replaces_a_connected_one(self):
        pomale = self.add("pomale")
        self.app.answer = {"scopes": ["read", "checkin"]}
        self.connect(pomale)
        read = self.sam.put(f"/v1/account/keys/{pomale}", json={"key": "pm_made-by-hand"}).json()
        self.assertEqual((read["connected"], read["account_name"]), (False, None))
        self.assertEqual(self.app.withdrawn, ["ak_connected-key-1"])

    def test_with_the_account_the_connections_go(self):
        self.connect()
        self.start()
        response = self.sam.request("DELETE", "/v1/account", json={"password": PASSWORD})
        self.assertEqual(response.status_code, 204, response.text)
        self.assertEqual(self.app.withdrawn, ["ak_connected-key-1"])
        self.assertEqual((self.rows(SourceConnection), self.rows(SourceKey)), ([], []))

    def test_with_an_account_an_admin_deletes_too(self):
        self.connect()
        self.assertEqual(self.alex.delete(f"/v1/admin/users/{self.sam_id}").status_code, 204)
        self.assertEqual(self.app.withdrawn, ["ak_connected-key-1"])

    def test_with_the_app_the_connections_go(self):
        self.connect()
        self.connect(client=self.alex)
        self.assertEqual(self.alex.delete(f"/v1/admin/apps/{self.kochma}").status_code, 204)
        self.assertEqual(sorted(self.app.withdrawn), ["ak_connected-key-1", "ak_connected-key-2"])
        self.assertEqual(self.rows(SourceKey), [])


if __name__ == "__main__":
    unittest.main()
