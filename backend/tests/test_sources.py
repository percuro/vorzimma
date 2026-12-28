"""The apps of the overview: only admins manage them; keys are stored encrypted and never shown."""

import json
import unittest
from unittest import mock

from app.models.source import Source, SourceKey
from app.services import secret_box
from tests.support import OIDC_ENV, UsersSetupMixin, link_to_provider

POMALE = {"kind": "pomale", "name": "pomale", "public_url": "https://habits.example.org"}
KOCHMA = {
    "kind": "kochma",
    "name": "kochma",
    "public_url": "https://kitchen.example.org/",
    "internal_url": "http://kochma:8000",
    "group_id": 4,
}
SAM_KEY = "pm_sams-very-own-key-1234"
HOUSEHOLD_KEY = "ak_household-key-5678"


def code(response, status_code: int) -> str:
    assert response.status_code == status_code, f"{response.status_code} != {status_code}: {response.text}"
    return response.json()["detail"]["code"]


class SourceTestCase(UsersSetupMixin, unittest.TestCase):
    def add(self, body: dict) -> dict:
        response = self.alex.post("/v1/admin/apps", json=body)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def dump(self) -> str:
        """Everything in the database, as a backup (dump_sql) would contain it."""
        connection = self.env.engine.raw_connection()
        try:
            return "\n".join(connection.driver_connection.iterdump())
        finally:
            connection.close()


class AdminAppsTests(SourceTestCase):
    def test_only_admins_manage_apps(self):
        self.assertEqual(code(self.sam.get("/v1/admin/apps"), 403), "instance_admin_only")
        self.assertEqual(code(self.sam.post("/v1/admin/apps", json=POMALE), 403), "instance_admin_only")
        source = self.add(POMALE)
        self.assertEqual(
            code(self.sam.patch(f"/v1/admin/apps/{source['id']}", json={"name": "x"}), 403), "instance_admin_only"
        )
        key = {"key": HOUSEHOLD_KEY}
        self.assertEqual(code(self.sam.put(f"/v1/admin/apps/{source['id']}/key", json=key), 403), "instance_admin_only")

    def test_add_change_order_and_remove(self):
        pomale = self.add(POMALE)
        kochma = self.add(KOCHMA)
        self.assertEqual(kochma["public_url"], "https://kitchen.example.org")
        self.assertEqual((kochma["group_id"], kochma["key_holder"]), (4, "household"))
        self.assertEqual((pomale["key_holder"], pomale["group_id"]), ("person", None))
        self.assertEqual([s["name"] for s in self.alex.get("/v1/admin/apps").json()], ["pomale", "kochma"])

        changed = self.alex.patch(f"/v1/admin/apps/{kochma['id']}", json={"name": "Küche", "internal_url": None})
        self.assertEqual((changed.json()["name"], changed.json()["internal_url"]), ("Küche", None))
        # Only what is sent changes
        self.assertEqual(changed.json()["group_id"], 4)

        order = self.alex.put("/v1/admin/apps/order", json={"ids": [kochma["id"], pomale["id"]]}).json()
        self.assertEqual([s["name"] for s in order], ["Küche", "pomale"])
        self.assertEqual(
            code(self.alex.put("/v1/admin/apps/order", json={"ids": [kochma["id"]]}), 422), "order_incomplete"
        )

        self.assertEqual(self.alex.delete(f"/v1/admin/apps/{pomale['id']}").status_code, 204)
        self.assertEqual(code(self.alex.delete(f"/v1/admin/apps/{pomale['id']}"), 404), "source_not_found")
        events = [e["event"] for e in self.alex.get("/v1/admin/security-log").json()["events"]]
        self.assertIn("admin.app_added", events)
        self.assertIn("admin.app_changed", events)
        self.assertIn("admin.app_removed", events)

    def test_addresses_are_checked(self):
        for bad in (
            "habits.example.org",
            "ftp://habits.example.org",
            "https://user:pw@habits.example.org",
            "https://habits.example.org/api",
            "https://habits.example.org?x=1",
            "https://habits.example.org:port",
            "",
        ):
            with self.subTest(address=bad):
                response = self.alex.post("/v1/admin/apps", json={**POMALE, "public_url": bad})
                self.assertEqual(response.status_code, 422, response.text)
        response = self.alex.post("/v1/admin/apps", json={**POMALE, "internal_url": "javascript:alert(1)"})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.alex.post("/v1/admin/apps", json={**POMALE, "kind": "other"}).status_code, 422)

    def test_household_key_only_for_household_apps(self):
        pomale = self.add(POMALE)
        response = self.alex.put(f"/v1/admin/apps/{pomale['id']}/key", json={"key": HOUSEHOLD_KEY})
        self.assertEqual(code(response, 409), "no_household_key")

    def test_household_key_is_write_only(self):
        kochma = self.add(KOCHMA)
        response = self.alex.put(f"/v1/admin/apps/{kochma['id']}/key", json={"key": HOUSEHOLD_KEY})
        self.assertEqual(response.json()["household_key_hint"], "5678")
        everything = json.dumps(
            [self.alex.get("/v1/admin/apps").json(), self.sam.get("/v1/account/keys").json(), response.json()]
        )
        self.assertNotIn(HOUSEHOLD_KEY, everything)
        self.assertNotIn(HOUSEHOLD_KEY, self.dump())
        sam_view = self.sam.get("/v1/account/keys").json()[0]
        self.assertEqual((sam_view["key_holder"], sam_view["has_key"], sam_view["hint"]), ("household", True, None))
        removed = self.alex.delete(f"/v1/admin/apps/{kochma['id']}/key").json()
        self.assertIsNone(removed["household_key_hint"])
        self.assertFalse(self.sam.get("/v1/account/keys").json()[0]["has_key"])


class OwnKeyTests(SourceTestCase):
    def setUp(self):
        super().setUp()
        self.pomale = self.add(POMALE)
        self.kochma = self.add(KOCHMA)

    def test_enter_replace_and_remove(self):
        url = f"/v1/account/keys/{self.pomale['id']}"
        entered = self.sam.put(url, json={"key": SAM_KEY})
        self.assertEqual(entered.status_code, 200, entered.text)
        self.assertEqual((entered.json()["has_key"], entered.json()["hint"]), (True, "1234"))
        self.sam.put(url, json={"key": "pm_another-key-of-sam-9999"})
        own = self.sam.get("/v1/account/keys").json()
        self.assertEqual(
            [(k["name"], k["has_key"], k["hint"]) for k in own], [("pomale", True, "9999"), ("kochma", False, None)]
        )
        # alex has no key of their own
        self.assertFalse(self.alex.get("/v1/account/keys").json()[0]["has_key"])
        with self.env.SessionLocal() as db:
            self.assertEqual(db.query(SourceKey).count(), 1)
        self.assertEqual(self.sam.delete(url).status_code, 200)
        self.assertFalse(self.sam.get("/v1/account/keys").json()[0]["has_key"])
        events = [e["event"] for e in self.sam.get("/v1/account/security-log").json()["events"]]
        self.assertIn("account.app_key_set", events)
        self.assertIn("account.app_key_removed", events)

    def test_key_is_never_shown_and_not_readable_in_a_dump(self):
        self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": SAM_KEY})
        answers = [
            self.sam.get("/v1/account/keys").text,
            self.sam.get("/v1/account/export.json").text,
            self.alex.get("/v1/admin/apps").text,
            self.alex.get("/v1/admin/users").text,
            self.alex.get("/v1/admin/security-log").text,
        ]
        for answer in answers:
            self.assertNotIn(SAM_KEY, answer)
        self.assertNotIn(SAM_KEY, self.dump())
        with self.env.SessionLocal() as db:
            sealed = db.query(SourceKey).one().secret
        self.assertEqual(secret_box.unseal(sealed), SAM_KEY)
        # With another SECRETS_KEY the stored key cannot be read
        with mock.patch.dict("os.environ", {"SECRETS_KEY": "b3RoZXIta2V5LW9mLTMyLWJ5dGVzLWZvci1mZXJuZXQ="}):
            self.assertIsNone(secret_box.unseal(sealed))

    def test_keys_only_for_personal_apps(self):
        response = self.sam.put(f"/v1/account/keys/{self.kochma['id']}", json={"key": SAM_KEY})
        self.assertEqual(code(response, 409), "no_personal_key")
        self.assertEqual(code(self.sam.put("/v1/account/keys/999", json={"key": SAM_KEY}), 404), "source_not_found")

    def test_disabled_apps_are_not_listed(self):
        self.alex.patch(f"/v1/admin/apps/{self.pomale['id']}", json={"enabled": False})
        self.assertEqual([k["name"] for k in self.sam.get("/v1/account/keys").json()], ["kochma"])
        response = self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": SAM_KEY})
        self.assertEqual(code(response, 404), "source_not_found")

    def test_key_must_look_like_a_key(self):
        url = f"/v1/account/keys/{self.pomale['id']}"
        for bad in ("short", "pm_with space inside", "pm_line\nbreak-1234", "x" * 201):
            with self.subTest(key=bad):
                self.assertEqual(self.sam.put(url, json={"key": bad}).status_code, 422)
        # Spaces around a pasted key are dropped
        self.assertEqual(self.sam.put(url, json={"key": f"  {SAM_KEY}\n"}).json()["hint"], "1234")

    def test_removing_an_app_removes_its_keys(self):
        self.sam.put(f"/v1/account/keys/{self.pomale['id']}", json={"key": SAM_KEY})
        self.alex.delete(f"/v1/admin/apps/{self.pomale['id']}")
        with self.env.SessionLocal() as db:
            self.assertEqual(db.query(SourceKey).count(), 0)
            self.assertEqual(db.query(Source).count(), 1)


if __name__ == "__main__":
    unittest.main()


class PassLoginTests(SourceTestCase):
    """Apps on the same login provider open with ?via=provider, for people linked to it."""

    def setUp(self):
        super().setUp()
        environment = mock.patch.dict("os.environ", OIDC_ENV)
        environment.start()
        self.addCleanup(environment.stop)
        link_to_provider(self.env, "sam")

    def dock(self, client) -> dict[str, str]:
        return {app["name"]: app["open_url"] for app in client.get("/v1/account/keys").json()}

    def test_admins_set_it_and_it_is_logged(self):
        pomale = self.add({**POMALE, "pass_login": True})
        kochma = self.add(KOCHMA)
        self.assertEqual((pomale["pass_login"], kochma["pass_login"]), (True, False))
        changed = self.alex.patch(f"/v1/admin/apps/{kochma['id']}", json={"pass_login": True}).json()
        self.assertTrue(changed["pass_login"])
        # Another change leaves it as it is
        self.assertTrue(self.alex.patch(f"/v1/admin/apps/{kochma['id']}", json={"name": "Küche"}).json()["pass_login"])
        events = self.alex.get("/v1/admin/security-log").json()["events"]
        changes = [e for e in events if e["event"] == "admin.app_changed"]
        self.assertIn(["pass_login"], [e["details"].get("fields") for e in changes])

    def test_only_people_linked_to_the_provider_pass_through(self):
        self.add({**POMALE, "pass_login": True})
        self.add(KOCHMA)
        self.assertEqual(
            self.dock(self.sam),
            {
                "pomale": "https://habits.example.org/today?via=provider",
                "kochma": "https://kitchen.example.org/g/4/plan",
            },
        )
        # alex logs in with a password only: the app's own login page
        self.assertEqual(self.dock(self.alex)["pomale"], "https://habits.example.org/today")

    def test_not_without_a_provider_here(self):
        self.add({**POMALE, "pass_login": True})
        with mock.patch.dict("os.environ", {"OIDC_ISSUER": ""}):
            self.assertEqual(self.dock(self.sam)["pomale"], "https://habits.example.org/today")
