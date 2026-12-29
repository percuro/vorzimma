"""Accounts: registration, password, devices, instance admin, deletion, exports."""

import json
import unittest
from unittest import mock

from app.models.source import SourceKey
from tests.support import PASSWORD, ApiTestEnvironment, UsersSetupMixin, accept, token_of

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"


def code(response, status_code: int) -> str:
    assert response.status_code == status_code, f"{response.status_code} != {status_code}: {response.text}"
    return response.json()["detail"]["code"]


class MetaAndRegistrationTests(unittest.TestCase):
    def setUp(self):
        self.env = ApiTestEnvironment()

    def tearDown(self):
        self.env.close()

    def register(self, **fields):
        body = {"username": "kim", "password": PASSWORD, **fields}
        return self.env.client(None).post("/v1/auth/register", json=body)

    def test_meta_defaults(self):
        meta = self.env.client(None).get("/v1/meta").json()
        self.assertEqual(meta["registration"], "invite")
        self.assertTrue(meta["setup_needed"])
        self.assertEqual(meta["links"], {"imprint_url": None, "privacy_url": None, "terms_url": None})
        self.assertNotIn("limits", meta)

    def test_meta_shows_operator_links(self):
        env = {"IMPRINT_URL": "https://example.org/imprint"}
        with mock.patch.dict("os.environ", env):
            meta = self.env.client(None).get("/v1/meta").json()
        self.assertEqual(meta["links"]["imprint_url"], "https://example.org/imprint")

    def test_registration_closed_by_default(self):
        self.env.create_user("alex", role="admin")
        self.assertEqual(code(self.register(), 403), "registration_closed")

    def test_open_registration(self):
        self.env.create_user("alex", role="admin")
        with mock.patch.dict("os.environ", {"REGISTRATION": "open"}):
            response = self.register(display_name="Kim", locale="en")
            self.assertEqual(response.status_code, 201, response.text)
            me = response.json()
            self.assertEqual((me["username"], me["role"], me["locale"]), ("kim", "user", "en"))
            self.assertEqual(code(self.register(), 409), "username_taken")
            self.assertEqual(code(self.register(username="K"), 422), "username_invalid")

    def test_open_registration_needs_setup_first(self):
        with mock.patch.dict("os.environ", {"REGISTRATION": "open"}):
            self.assertEqual(code(self.register(), 409), "setup_required")

    def test_open_registration_with_terms(self):
        self.env.create_user("alex", role="admin")
        with mock.patch.dict("os.environ", {"REGISTRATION": "open", "TERMS_URL": "https://example.org/terms"}):
            self.assertEqual(code(self.register(), 422), "terms_not_accepted")
            self.assertEqual(self.register(accept_terms=True).status_code, 201)

    def test_registration_is_rate_limited(self):
        self.env.create_user("alex", role="admin")
        with mock.patch.dict("os.environ", {"REGISTRATION": "open"}):
            for i in range(5):
                self.assertEqual(self.register(username=f"kim{i}").status_code, 201)
            self.assertEqual(code(self.register(username="kim9"), 429), "too_many_attempts")


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.env = ApiTestEnvironment()
        self.env.create_user("alex", role="admin")
        self.phone = self.env.client(None)
        self.phone.headers["User-Agent"] = IPHONE
        self.phone.post("/v1/auth/login", json={"username": "alex", "password": PASSWORD})
        self.laptop = self.env.client(None)
        self.laptop.headers["User-Agent"] = FIREFOX
        self.laptop.post("/v1/auth/login", json={"username": "alex", "password": PASSWORD})

    def tearDown(self):
        self.env.close()

    def test_device_list(self):
        sessions = self.phone.get("/v1/account/sessions").json()
        self.assertEqual(
            sorted((s["device"], s["current"]) for s in sessions),
            [("Linux · Firefox", False), ("iPhone · Safari", True)],
        )

    def test_revoke_other_device(self):
        laptop_id = next(s["id"] for s in self.phone.get("/v1/account/sessions").json() if not s["current"])
        self.assertEqual(self.phone.delete(f"/v1/account/sessions/{laptop_id}").status_code, 204)
        self.assertEqual(self.laptop.get("/v1/auth/me").status_code, 401)
        self.assertEqual(self.phone.get("/v1/auth/me").status_code, 200)

    def test_revoke_all_others(self):
        self.assertEqual(self.phone.post("/v1/account/sessions/revoke-others").status_code, 204)
        self.assertEqual(self.laptop.get("/v1/auth/me").status_code, 401)
        self.assertEqual(len(self.phone.get("/v1/account/sessions").json()), 1)

    def test_change_password(self):
        new = "ein-neues-passwort-456"
        wrong = self.phone.post("/v1/account/password", json={"current_password": "nope", "new_password": new})
        self.assertEqual(code(wrong, 403), "wrong_password")
        short = self.phone.post("/v1/account/password", json={"current_password": PASSWORD, "new_password": "x"})
        self.assertEqual(code(short, 422), "password_too_short")
        ok = self.phone.post("/v1/account/password", json={"current_password": PASSWORD, "new_password": new})
        self.assertEqual(ok.status_code, 204)
        # This device stays logged in, all others are logged out
        self.assertEqual(self.phone.get("/v1/auth/me").status_code, 200)
        self.assertEqual(self.laptop.get("/v1/auth/me").status_code, 401)
        self.assertEqual(self.env.client("alex", password=new).get("/v1/auth/me").status_code, 200)

    def test_my_data_export(self):
        data = self.phone.get("/v1/account/export.json")
        self.assertIn("attachment", data.headers["Content-Disposition"])
        body = data.json()
        self.assertEqual(body["format"], "account-export/1")
        self.assertEqual(body["account"]["username"], "alex")
        self.assertNotIn("password_hash", json.dumps(body))
        self.assertEqual(body["app_keys"], [])
        self.assertEqual(body["app_invitations"], [])
        self.assertEqual(len(body["sessions"]), 2)


class AdminTests(unittest.TestCase):
    def setUp(self):
        self.env = ApiTestEnvironment()
        self.env.create_user("alex", role="admin")
        self.env.create_user("sam")
        self.alex = self.env.client("alex")
        self.sam = self.env.client("sam")
        users = self.alex.get("/v1/admin/users").json()
        self.ids = {user["username"]: user["id"] for user in users}

    def tearDown(self):
        self.env.close()

    def test_only_admins(self):
        self.assertEqual(code(self.sam.get("/v1/admin/users"), 403), "instance_admin_only")
        self.assertEqual(code(self.sam.post("/v1/admin/invitations", json={}), 403), "instance_admin_only")

    def test_account_list_has_no_keys(self):
        users = self.alex.get("/v1/admin/users").json()
        self.assertEqual({user["username"] for user in users}, {"alex", "sam"})
        self.assertNotIn("key", json.dumps(users))

    def test_deactivate_logs_out_everywhere(self):
        response = self.alex.patch(f"/v1/admin/users/{self.ids['sam']}", json={"is_active": False})
        self.assertFalse(response.json()["is_active"])
        self.assertEqual(self.sam.get("/v1/auth/me").status_code, 401)
        login = self.env.client(None).post("/v1/auth/login", json={"username": "sam", "password": PASSWORD})
        self.assertEqual(login.status_code, 401)
        self.alex.patch(f"/v1/admin/users/{self.ids['sam']}", json={"is_active": True})
        self.assertEqual(self.env.client("sam").get("/v1/auth/me").status_code, 200)

    def test_last_admin_is_protected(self):
        alex = f"/v1/admin/users/{self.ids['alex']}"
        self.assertEqual(code(self.alex.patch(alex, json={"role": "user"}), 409), "last_instance_admin")
        self.assertEqual(code(self.alex.patch(alex, json={"is_active": False}), 409), "self_deactivate")
        self.assertEqual(code(self.alex.delete(alex), 409), "self_delete")
        self.alex.patch(f"/v1/admin/users/{self.ids['sam']}", json={"role": "admin"})
        self.assertEqual(self.alex.patch(alex, json={"role": "user"}).json()["role"], "user")

    def test_password_reset_link(self):
        link = self.alex.post(f"/v1/admin/users/{self.ids['sam']}/password-reset").json()
        anonymous = self.env.client(None)
        info = anonymous.post("/v1/invites/inspect", json={"token": token_of(link["url"])}).json()
        self.assertEqual((info["kind"], info["username"]), ("password_reset", "sam"))
        new = "ein-neues-passwort-456"
        self.assertEqual(accept(anonymous, link["url"], password=new).json()["kind"], "password_reset")
        self.assertEqual(anonymous.get("/v1/auth/me").json()["username"], "sam")
        # The old session is gone, the link is used up
        self.assertEqual(self.sam.get("/v1/auth/me").status_code, 401)
        self.assertEqual(code(accept(self.env.client(None), link["url"], password=new), 404), "invite_invalid")

    def test_signup_invitation(self):
        link = self.alex.post("/v1/admin/invitations", json={"role": "admin", "note": "for Kim"}).json()
        listed = self.alex.get("/v1/admin/invitations").json()
        self.assertEqual([(i["note"], i["role"]) for i in listed], [("for Kim", "admin")])
        client = self.env.client(None)
        response = accept(client, link["url"], username="kim", display_name="Kim", password=PASSWORD)
        self.assertEqual(response.json(), {"kind": "signup"})
        self.assertEqual(client.get("/v1/auth/me").json()["role"], "admin")
        self.assertEqual(self.alex.get("/v1/admin/invitations").json(), [])

    def test_revoke_invitation(self):
        link = self.alex.post("/v1/admin/invitations", json={}).json()
        self.assertEqual(self.alex.delete(f"/v1/admin/invitations/{link['id']}").status_code, 204)
        response = accept(self.env.client(None), link["url"], username="kim", password=PASSWORD)
        self.assertEqual(code(response, 404), "invite_invalid")

    def test_wrong_tokens_are_rate_limited(self):
        client = self.env.client(None)
        for _ in range(20):
            client.post("/v1/invites/inspect", json={"token": "wrong-token-wrong-token"})
        self.assertEqual(code(client.post("/v1/invites/inspect", json={"token": "x" * 20}), 429), "too_many_attempts")


class DeletionTests(UsersSetupMixin, unittest.TestCase):
    def delete_sam(self):
        response = self.sam.request("DELETE", "/v1/account", json={"password": PASSWORD})
        self.assertEqual(response.status_code, 204, response.text)

    def test_wrong_password(self):
        response = self.sam.request("DELETE", "/v1/account", json={"password": "wrong-password"})
        self.assertEqual(code(response, 403), "wrong_password")

    def test_name_and_keys_disappear(self):
        source = self.alex.post(
            "/v1/admin/apps", json={"kind": "pomale", "name": "pomale", "public_url": "https://habits.example.org"}
        ).json()
        self.assertEqual(
            self.sam.put(f"/v1/account/keys/{source['id']}", json={"key": "pm_secret-of-sam"}).status_code, 200
        )
        self.delete_sam()
        with self.env.SessionLocal() as db:
            self.assertEqual(db.query(SourceKey).count(), 0)
        # The admins' list no longer shows the account
        self.assertNotIn(self.sam_id, [u["id"] for u in self.alex.get("/v1/admin/users").json()])
        # Login is gone; the name is free again
        login = self.env.client(None).post("/v1/auth/login", json={"username": "sam", "password": PASSWORD})
        self.assertEqual(login.status_code, 401)
        self.env.create_user("sam")

    def test_deleted_account_cannot_be_reactivated(self):
        self.delete_sam()
        response = self.alex.patch(f"/v1/admin/users/{self.sam_id}", json={"is_active": True})
        self.assertEqual(code(response, 404), "account_not_found")

    def test_last_instance_admin_cannot_delete_itself(self):
        response = self.alex.request("DELETE", "/v1/account", json={"password": PASSWORD})
        self.assertEqual(code(response, 409), "last_instance_admin")

    def test_admin_deletes_account(self):
        self.assertEqual(self.alex.delete(f"/v1/admin/users/{self.sam_id}").status_code, 204)
        self.assertEqual(self.sam.get("/v1/auth/me").status_code, 401)
        self.assertNotIn(self.sam_id, [u["id"] for u in self.alex.get("/v1/admin/users").json()])


if __name__ == "__main__":
    unittest.main()
