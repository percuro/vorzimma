"""The message in the morning: encryption and VAPID, the devices, what it says, and when it goes out.

Messages are captured by replacing push.post and decrypted with http_ece, an implementation
independent of app/services/push.py, the way a browser would.
"""

import base64
import json
import os
import tempfile
import unittest
from datetime import UTC, date, datetime
from pathlib import Path
from unittest import mock

import http_ece
import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

from app.config import get_push_settings
from app.models.push import InstanceKey, PushSubscription
from app.models.user import User
from app.schemas.today import TodayRead
from app.services import notification_service, push, today_service
from app.services.push import b64url, b64url_decode, encrypt, endpoint_allowed, vapid_authorization
from tests.support import PASSWORD, UsersSetupMixin
from tests.test_accounts import code
from tests.test_today import CHORES_KEY, HOUSEHOLD_KEY, FakeApps


class Device:
    """A browser with its own push keys."""

    def __init__(self, name: str):
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.auth = os.urandom(16)
        self.endpoint = f"https://fcm.googleapis.com/fcm/send/{name}"

    def subscription(self, locale: str | None = "de") -> dict:
        public = self.key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        return {
            "endpoint": self.endpoint,
            "keys": {"p256dh": b64url(public), "auth": b64url(self.auth)},
            "locale": locale,
        }

    def read(self, body: bytes) -> dict:
        return json.loads(http_ece.decrypt(body, private_key=self.key, auth_secret=self.auth, version="aes128gcm"))


class PushServiceStub:
    """Stands in for the push services: records requests, answers with a chosen status."""

    def __init__(self):
        self.sent: list[tuple[str, bytes, dict]] = []
        self.status = 201
        self._patch = mock.patch.object(push, "post", self.post)

    def post(self, endpoint: str, body: bytes, headers: dict) -> int:
        self.sent.append((endpoint, body, headers))
        return self.status

    def __enter__(self):
        self._patch.start()
        return self

    def __exit__(self, *exc):
        self._patch.stop()

    def messages(self, device: Device) -> list[dict]:
        return [device.read(body) for endpoint, body, _ in self.sent if endpoint == device.endpoint]


class CryptoTest(unittest.TestCase):
    def test_a_browser_can_decrypt_the_message(self):
        device = Device("crypto")
        sub = device.subscription()
        payload = json.dumps({"title": "Grüß dich", "body": "x" * 2000}).encode()
        body = encrypt(payload, sub["keys"]["p256dh"], sub["keys"]["auth"])
        self.assertEqual(device.read(body), json.loads(payload))
        # Header: 16 bytes salt, record size 4096, then the sender's 65-byte public key
        self.assertEqual(int.from_bytes(body[16:20], "big"), 4096)
        self.assertEqual(body[20], 65)
        # A fresh key and salt every time
        self.assertNotEqual(body, encrypt(payload, sub["keys"]["p256dh"], sub["keys"]["auth"]))

    def test_vapid_signature(self):
        key = ec.generate_private_key(ec.SECP256R1())
        header = vapid_authorization(
            key, "https://fcm.googleapis.com/fcm/send/abc", "mailto:ops@example.org", 1_000_000
        )
        token, public = header.removeprefix("vapid t=").split(", k=")
        signing_input, signature = token.rsplit(".", 1)
        raw = b64url_decode(signature)
        der = encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big"))
        verifier = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), b64url_decode(public))
        verifier.verify(der, signing_input.encode(), ec.ECDSA(hashes.SHA256()))  # raises if wrong
        head, claims = (json.loads(base64.urlsafe_b64decode(p + "==")) for p in signing_input.split("."))
        self.assertEqual(head, {"typ": "JWT", "alg": "ES256"})
        self.assertEqual(
            claims, {"aud": "https://fcm.googleapis.com", "exp": 1_000_000 + 12 * 3600, "sub": "mailto:ops@example.org"}
        )

    def test_only_known_push_services(self):
        env = {"PUBLIC_URL": "https://home.example.org", "PUSH": "", "PUSH_ALLOWED_HOSTS": "push.example.net"}
        with mock.patch.dict("os.environ", env):
            settings = get_push_settings()
        allowed = [
            "https://fcm.googleapis.com/fcm/send/x",
            "https://updates.push.services.mozilla.com/wpush/v2/x",
            "https://web.push.apple.com/x",
            "https://db5p.notify.windows.com/w/?token=x",
            "https://push.example.net/x",
        ]
        refused = [
            "http://fcm.googleapis.com/fcm/send/x",
            "https://fcm.googleapis.com.evil.example/x",
            "https://evilfcm.googleapis.com.example/x",
            "https://fcm.googleapis.com:8443/x",
            "https://user:pw@fcm.googleapis.com/x",
            "https://127.0.0.1/x",
            "https://localhost/x",
            "file:///etc/passwd",
        ]
        for url in allowed:
            self.assertTrue(endpoint_allowed(url, settings), url)
        for url in refused:
            self.assertFalse(endpoint_allowed(url, settings), url)


class PushMixin(UsersSetupMixin):
    def setUp(self):
        super().setUp()
        self.stub = PushServiceStub().__enter__()
        self.device = Device("sam")

    def tearDown(self):
        self.stub.__exit__()
        super().tearDown()

    def subscribe(self, client, device: Device, locale: str | None = "de"):
        response = client.post("/v1/account/push-subscription", json=device.subscription(locale))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def state(self, client=None) -> dict:
        return (client or self.sam).get("/v1/account/notifications").json()

    def db(self):
        return self.env.SessionLocal()


class DevicesTest(PushMixin, unittest.TestCase):
    def test_nobody_gets_anything_unasked(self):
        self.assertEqual(self.state(), {"hour": 7, "this_device": False, "devices": 0})

    def test_meta_offers_a_stable_key(self):
        first = self.alex.get("/v1/meta").json()["vapid_public_key"]
        self.assertEqual(len(b64url_decode(first)), 65)
        self.assertEqual(self.env.client(None).get("/v1/meta").json()["vapid_public_key"], first)

    def test_the_key_is_kept_sealed_and_a_lost_secret_makes_a_new_one(self):
        first = self.alex.get("/v1/meta").json()["vapid_public_key"]
        self.subscribe(self.sam, self.device)
        with self.db() as db:
            self.assertNotIn("PRIVATE KEY", db.query(InstanceKey).one().secret)
        with mock.patch.dict("os.environ", {"SECRETS_KEY": "YW5vdGhlci1rZXktb2YtMzItYnl0ZXMtZm9yLXRlc3Q="}):
            second = self.alex.get("/v1/meta").json()["vapid_public_key"]
            self.assertNotEqual(first, second)
            self.assertEqual(self.alex.get("/v1/meta").json()["vapid_public_key"], second)
        # What was subscribed with the key before can no longer be reached
        self.assertEqual(self.state()["devices"], 0)

    def test_this_device_and_the_hour(self):
        self.assertEqual(self.subscribe(self.sam, self.device), {"hour": 7, "this_device": True, "devices": 1})
        # Another login of sam does not receive anything yet
        self.assertFalse(self.state(self.env.client("sam"))["this_device"])
        self.assertEqual(self.sam.put("/v1/account/notifications", json={"hour": 6}).json()["hour"], 6)
        self.assertEqual(self.sam.put("/v1/account/notifications", json={"hour": 24}).status_code, 422)
        self.assertEqual(self.env.client(None).get("/v1/account/notifications").status_code, 401)

    def test_refuses_unknown_services_and_broken_keys(self):
        unknown = {**self.device.subscription(), "endpoint": "https://push.example.org/x"}
        self.assertEqual(
            code(self.sam.post("/v1/account/push-subscription", json=unknown), 422), "push_service_unknown"
        )
        broken = self.device.subscription()
        broken["keys"]["p256dh"] = b64url(b"\x04" + b"\x01" * 64)  # not a point on the curve
        self.assertEqual(
            code(self.sam.post("/v1/account/push-subscription", json=broken), 422), "push_subscription_invalid"
        )

    def test_the_same_browser_moves_to_whoever_logs_in(self):
        self.subscribe(self.sam, self.device)
        self.subscribe(self.alex, self.device)
        self.assertEqual((self.state()["devices"], self.state(self.alex)["devices"]), (0, 1))

    def test_somebody_else_logs_in_on_the_same_device(self):
        self.subscribe(self.sam, self.device)
        login = {"username": "sam", "password": PASSWORD}
        self.assertEqual(self.sam.post("/v1/auth/login", json=login).status_code, 200)
        self.assertEqual(self.subscriptions(), 1)
        login["username"] = "alex"
        self.assertEqual(self.sam.post("/v1/auth/login", json=login).status_code, 200)
        self.assertEqual(self.subscriptions(), 0)

    def subscriptions(self) -> int:
        with self.db() as db:
            return db.query(PushSubscription).count()

    def test_unsubscribe_and_logout(self):
        self.subscribe(self.sam, self.device)
        # Nobody ends the message of somebody else
        gone = {"endpoint": self.device.endpoint}
        self.alex.request("DELETE", "/v1/account/push-subscription", json=gone)
        self.assertEqual(self.state()["devices"], 1)
        self.assertEqual(self.sam.request("DELETE", "/v1/account/push-subscription", json=gone).status_code, 204)
        self.assertEqual(self.state()["devices"], 0)
        self.subscribe(self.sam, self.device)
        self.assertEqual(self.sam.post("/v1/auth/logout").status_code, 204)
        with self.db() as db:
            self.assertEqual(db.query(PushSubscription).count(), 0)

    def test_test_message_to_this_device(self):
        self.subscribe(self.sam, self.device)
        self.assertEqual(code(self.alex.post("/v1/account/push-test"), 409), "push_not_subscribed")
        self.assertEqual(self.sam.post("/v1/account/push-test").status_code, 202)
        [message] = self.stub.messages(self.device)
        self.assertEqual((message["title"], message["url"]), ("Mitteilungen funktionieren", "/profile"))
        _endpoint, _body, headers = self.stub.sent[0]
        self.assertEqual(headers["Content-Encoding"], "aes128gcm")
        self.assertTrue(headers["Authorization"].startswith("vapid t="))

    def test_gone_subscriptions_are_removed(self):
        self.subscribe(self.sam, self.device)
        self.stub.status = 410
        self.sam.post("/v1/account/push-test")
        self.assertEqual(self.state()["devices"], 0)

    def test_switched_off(self):
        with mock.patch.dict("os.environ", {"PUSH": "off"}):
            self.assertIsNone(self.sam.get("/v1/meta").json()["vapid_public_key"])
            response = self.sam.post("/v1/account/push-subscription", json=self.device.subscription())
            self.assertEqual(code(response, 409), "push_disabled")
            self.assertEqual(code(self.sam.post("/v1/account/push-test"), 409), "push_disabled")
        self.assertEqual(self.stub.sent, [])

    def test_push_dir_writes_files_instead(self):
        self.subscribe(self.sam, self.device)
        with tempfile.TemporaryDirectory() as directory, mock.patch.dict("os.environ", {"PUSH_DIR": directory}):
            self.sam.post("/v1/account/push-test")
            [file] = Path(directory).glob("*.json")
            written = json.loads(file.read_text())
        self.assertEqual((written["endpoint"], written["url"]), (self.device.endpoint, "/profile"))
        self.assertEqual(self.stub.sent, [])

    def test_my_data_and_deleting_the_account(self):
        self.subscribe(self.sam, self.device)
        self.sam.put("/v1/account/notifications", json={"hour": 6})
        mine = self.sam.get("/v1/account/export.json").json()["notifications"]
        self.assertEqual((mine["hour"], [d["push_service"] for d in mine["devices"]]), (6, ["fcm.googleapis.com"]))
        self.assertNotIn(self.device.endpoint, json.dumps(mine))
        self.assertEqual(self.sam.request("DELETE", "/v1/account", json={"password": PASSWORD}).status_code, 204)
        with self.db() as db:
            self.assertEqual(db.query(PushSubscription).count(), 0)
            self.assertEqual(db.get(User, self.sam_id).morning_hour, 7)


def day_of(**kinds) -> TodayRead:
    """A day from the parts of the apps, by kind."""
    base = {"public_url": "", "open_url": "", "key_holder": None, "status": "ok"}
    parts = {
        "calendar": "calendar", "kochma": "kitchen", "machma": "chores", "fahrma": "car", "rennma": "training",
        "leistma": "money", "teilma": "shared",
    }  # fmt: skip
    return TodayRead.model_validate(
        {
            "date": "2026-11-24",
            "sources": [
                {**base, "id": index, "kind": kind, "name": kind, parts[kind]: data}
                for index, (kind, data) in enumerate(kinds.items())
            ],
        }
    )


def chore(title: str, **more) -> dict:
    return {"title": title, "list": "Wohnung", "overdue_days": 0, "turn_name": None, **more}


def chores(*due: dict) -> dict:
    return {"due": list(due), "due_count": len(due), "overdue_count": 0, "done": 0}


def event(title: str | None, starts: str, ends: str, *, whole_day: bool = False) -> dict:
    found = {"title": title, "location": "Praxis", "starts_on": starts[:10], "ends_on": ends[:10]}
    return found if whole_day else {**found, "starts_at": starts, "ends_at": ends}


def session(sport: str, minutes: int, *, done: bool) -> dict:
    return {"sport": sport, "minutes": minutes, "done": done}


SEVEN = datetime(2026, 11, 24, 7, 0)


class TextTest(unittest.TestCase):
    def text(self, locale: str = "de", now: datetime = SEVEN, **kinds) -> str | None:
        return notification_service.text_of(day_of(**kinds), now, locale)

    def test_a_day_with_nothing_on_says_nothing(self):
        self.assertIsNone(self.text())
        self.assertIsNone(self.text(machma=chores(), calendar={"events": [], "events_count": 0}))
        # Amounts are no reason for a message, and never in one
        due = [{"name": "Miete", "day": "2026-11-24", "cents": 95_000}]
        shared = {"open": [{"cents": 1200, "currency": "EUR", "to_me": False}]}
        self.assertIsNone(self.text(leistma={"free": None, "due": due}, teilma=shared))

    def test_events_and_the_own_car_by_their_time(self):
        calendar = {
            "events": [
                event("Zahnarzt", "2026-11-24T09:30:00", "2026-11-24T10:00:00"),
                event("Ferien", "2026-11-23T00:00:00", "2026-11-28T00:00:00", whole_day=True),
                event("Morgen", "2026-11-25T09:00:00", "2026-11-25T10:00:00"),
                event(None, "2026-11-24T18:00:00", "2026-11-24T19:00:00"),
            ],
            "events_count": 4,
        }
        reservation = {"car": "Golf", "starts_at": "2026-11-24T14:00:00", "ends_at": "2026-11-24T18:00:00"}
        car = {
            "reservations": [{**reservation, "name": "Sam", "mine": True}, {**reservation, "name": "A", "mine": False}],
            "reservations_count": 2, "open_trips": [], "balance": {"cents": -2350, "currency": "EUR"},
        }  # fmt: skip
        self.assertEqual(self.text(calendar=calendar, fahrma=car), "Ferien, 09:30 Zahnarzt, 14:00 Golf und 1 weitere")
        # Later in the day what is over is left out; an event nobody may read is only an event
        self.assertEqual(
            self.text("en", datetime(2026, 11, 24, 18, 0), calendar=calendar, fahrma=car), "Ferien and 18:00 Event"
        )

    def test_tasks_of_others_are_left_out(self):
        tasks = chores(
            chore("Müll", mine=True, turn_name="Sam", overdue_days=2),
            chore("Bad putzen", mine=False, turn_name="Alex"),
            chore("Pflanzen gießen", mine=False),
        )
        self.assertEqual(self.text(machma=tasks), "2 Aufgaben: Müll und Pflanzen gießen · 1 überfällig")
        self.assertEqual(self.text("en", machma=tasks), "2 tasks: Müll and Pflanzen gießen · 1 overdue")
        # With the household's key nobody knows who looks: the name is there
        self.assertEqual(self.text(machma=chores(chore("Müll", turn_name="Alex"))), "1 Aufgabe: Müll (Alex)")
        self.assertIsNone(self.text(machma=chores(chore("Bad putzen", mine=False, turn_name="Alex"))))

    def test_training_and_meals(self):
        meal = {"slot": "Abend", "kind": "recipe", "title": "Linsencurry", "done": False}
        kitchen = {
            "meals": [{**meal, "daytime": "evening"}, {**meal, "title": "Brot", "done": True}, {**meal, "title": None}],
            "shopping": [], "shopping_count": 0, "expiring": [], "expiring_count": 0,
        }  # fmt: skip
        training = {
            "sessions": [session("run", 50, done=False), session("swim", 40, done=True)],
            "minutes_done": 0, "minutes_planned": None, "last_days": [], "goal": None, "readiness": None,
            "balance": None,
        }  # fmt: skip
        self.assertEqual(self.text(kochma=kitchen, rennma=training), "Laufen, 50 min\nAbend: Linsencurry")


class MorningTest(PushMixin, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.apps = FakeApps()
        for kind, host, group, key in (("kochma", "kitchen", 4, HOUSEHOLD_KEY), ("machma", "chores", 2, CHORES_KEY)):
            app = {
                "kind": kind, "name": kind, "public_url": f"https://{host}.example.org",
                "internal_url": f"http://{host}.internal:8000", "group_id": group,
            }  # fmt: skip
            created = self.alex.post("/v1/admin/apps", json=app).json()
            self.alex.put(f"/v1/admin/apps/{created['id']}/key", json={"key": key})
        self.apps.machma = {"date": "2026-11-24", "due": [], "done": 0, "more": 0}
        self.subscribe(self.sam, self.device)

    def round(self, hour: int, minute: int = 0, day: int = 24) -> list[dict]:
        """A round of the loop at that time in Vienna; what sam's device then shows."""
        today_service.forget()
        self.stub.sent.clear()
        with self.db() as db, mock.patch.dict("os.environ", {"DEFAULT_TIMEZONE": "Europe/Vienna"}):
            now = datetime(2026, 11, day, hour - 1, minute, tzinfo=UTC)
            push.deliver(db, notification_service.run_due(db, now, httpx.MockTransport(self.apps)))
        return self.stub.messages(self.device)

    def test_once_a_day_at_its_hour(self):
        self.assertEqual(self.round(6, 59), [])
        self.assertEqual(self.apps.requests, [])
        [message] = self.round(7)
        self.assertEqual(message, {"title": "Heute für dich", "body": "Linsencurry", "url": "/", "tag": "morning"})
        self.assertEqual(self.round(7, 1), [])
        self.assertEqual(len(self.round(7, day=25)), 1)

    def test_a_late_start_catches_up_for_three_hours(self):
        self.assertEqual(self.round(10), [])
        self.assertEqual(len(self.round(9, 59)), 1)

    def test_the_hour_a_person_chose_and_their_language(self):
        self.sam.put("/v1/account/notifications", json={"hour": 20})
        self.sam.patch("/v1/auth/me", json={"locale": "en"})
        self.assertEqual(self.round(7), [])
        self.assertEqual([message["title"] for message in self.round(20)], ["Today for you"])

    def test_nothing_on_no_message(self):
        self.apps.kochma = {"day": "2026-11-24", "meals": [], "shopping": [], "expiring": []}
        self.assertEqual(self.round(7), [])
        with self.db() as db:
            self.assertEqual(db.get(User, self.sam_id).morning_sent_on, date(2026, 11, 24))
            self.assertIsNone(db.get(User, self.alex_id).morning_sent_on)

    def test_waits_a_while_for_an_app_that_does_not_answer(self):
        self.apps.machma = {"date": "2026-11-24", "due": [], "done": 0, "more": 0}
        self.apps.kochma_down = True
        self.assertEqual(self.round(7), [])
        self.apps.kochma_down = False
        self.assertEqual(len(self.round(7, 1)), 1)
        # The next day it stays away: the message goes out without it
        self.apps.kochma_down = True
        self.apps.machma["due"] = [
            {"title": "Müll", "list": "Wohnung", "due_on": "2026-11-25", "overdue_days": 0, "turn_name": None}
        ]
        self.assertEqual(self.round(7, 9, day=25), [])
        self.assertEqual([message["body"] for message in self.round(7, 10, day=25)], ["1 Aufgabe: Müll"])

    def test_not_after_logging_out_and_not_when_switched_off(self):
        with mock.patch.dict("os.environ", {"PUSH": "off"}):
            self.assertEqual(self.round(7), [])
        self.alex.patch(f"/v1/admin/users/{self.sam_id}", json={"is_active": False})
        self.assertEqual(self.round(7), [])


if __name__ == "__main__":
    unittest.main()
