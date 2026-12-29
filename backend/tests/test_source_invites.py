"""One invitation for the overview and the apps: who may do it, what it gives, and when it ends."""

import json
import unittest
from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, urlsplit

import httpx
from sqlalchemy import update

from app.models.source import SourceInvite, SourceKey
from app.services import source_invites
from app.services.auth_service import utcnow
from tests.support import PASSWORD, accept, token_of
from tests.test_connect import ConnectTestCase, FakeApp

LINK = "one-time-link-1234567890"


class InvitingApp(FakeApp):
    """An app that lets a key with `invite` ask for a one-time link."""

    def __init__(self):
        super().__init__()
        self.answer["scopes"] = ["read", "shopping", "kitchen", "invite"]
        self.invitation = httpx.Response(201, json={"token": LINK, "expires_at": "2026-11-24T10:30:00Z"})
        self.meanwhile = lambda: None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/connect/invitations" and not self.fail:
            self.requests.append(request)
            self.meanwhile()
            return self.invitation
        return super().__call__(request)

    @property
    def asked_by(self) -> list[str]:
        return [
            request.headers["Authorization"].removeprefix("Bearer ")
            for request in self.asked("POST", "/api/v1/connect/invitations")
        ]


class InviteTestCase(ConnectTestCase):
    def setUp(self):
        super().setUp()
        self.app = InvitingApp()

    def allow(self, source: int | None = None, client=None) -> dict:
        """The admin connects an app and agrees there that they may bring others."""
        client = client or self.alex
        source = source or self.kochma
        response = client.post(f"/v1/account/keys/{source}/connect", json={"invite": True})
        self.assertEqual(response.status_code, 200, response.text)
        asked = self.asked(response)
        self.app.challenge = asked["code_challenge"]
        finished = self.finish(asked["state"], client)
        self.assertEqual(finished.status_code, 200, finished.text)
        return finished.json()

    def asked(self, response: httpx.Response) -> dict[str, str]:
        return {name: values[0] for name, values in parse_qs(urlsplit(response.json()["url"]).fragment).items()}

    def invite(self, *sources: int, **more) -> httpx.Response:
        return self.alex.post("/v1/admin/invitations", json={"source_ids": list(sources), **more})

    def join(self, url: str, username: str = "anna"):
        client = self.env.client(None)
        response = accept(client, url, username=username, display_name="Anna B.", password=PASSWORD)
        self.assertEqual(response.status_code, 200, response.text)
        return client

    def anna(self):
        self.allow()
        return self.join(self.invite(self.kochma).json()["url"])

    def code(self, response: httpx.Response) -> tuple[int, str]:
        return response.status_code, response.json()["detail"]["code"]

    def begin(self, client, **options) -> httpx.Response:
        return client.post(f"/v1/account/keys/{self.kochma}/connect", json=options)


class AllowTests(InviteTestCase):
    def test_only_an_admin_who_wants_it_asks_for_it(self):
        self.assertEqual(self.start(client=self.alex)["scopes"], "read,shopping,kitchen")
        self.assertEqual(self.asked(self.begin(self.alex, invite=True))["scopes"], "read,shopping,kitchen,invite")
        self.assertEqual(self.asked(self.begin(self.sam, invite=True))["scopes"], "read,shopping,kitchen")

    def test_kept_with_the_key_and_when_connecting_again(self):
        read = self.allow()
        self.assertEqual((read["may_invite"], read["outdated"]), (True, False))
        self.assertEqual(self.start(client=self.alex)["scopes"], "read,shopping,kitchen,invite")

    def test_an_app_may_leave_it_out(self):
        self.app.answer["scopes"] = ["read", "shopping", "kitchen"]
        read = self.allow()
        self.assertEqual((read["connected"], read["may_invite"]), (True, False))
        self.assertEqual(self.code(self.invite(self.kochma)), (409, "app_invite_not_allowed"))

    def test_nobody_else_gets_it_from_an_app_that_says_so(self):
        self.assertFalse(self.connect()["may_invite"])
        self.assertEqual(self.rows(SourceKey)[0].scopes, "read shopping kitchen")

    def test_an_app_too_old_for_it(self):
        self.app.version = "1.8.1"
        self.start(client=self.alex)
        response = self.begin(self.alex, invite=True)
        self.assertEqual(self.code(response), (409, "app_too_old_to_connect"))
        self.assertEqual(response.json()["detail"]["params"]["needs_version"], "1.9.0-rc.1")

    def test_which_apps_can_come_along(self):
        self.add("machma")
        self.alex.post(
            "/v1/admin/apps", json={"kind": "calendar", "name": "Termine", "address": "https://cal.example.org/a.ics"}
        )
        self.allow()
        listed = self.alex.get("/v1/admin/invitations/apps").json()
        self.assertEqual(
            [(app["name"], app["allowed"], app["group_name"]) for app in listed],
            [("kochma", True, "WG Süd"), ("machma", False, None)],
        )
        self.assertEqual(self.sam.get("/v1/admin/invitations/apps").status_code, 403)


class InvitationTests(InviteTestCase):
    def test_the_link_names_the_apps_and_the_account_is_offered_them(self):
        self.allow()
        created = self.invite(self.kochma, note="Anna").json()
        [listed] = [entry for entry in self.alex.get("/v1/admin/invitations").json() if entry["note"] == "Anna"]
        self.assertEqual(listed["apps"], ["kochma"])
        inspected = self.env.client(None).post("/v1/invites/inspect", json={"token": token_of(created["url"])})
        self.assertEqual(inspected.json()["apps"], ["kochma"])
        # Nothing was asked of the app yet, and nothing is offered before the link is used
        self.assertEqual((self.app.asked_by, self.rows(SourceInvite)), ([], []))
        anna = self.join(created["url"])
        self.assertEqual(self.own(anna)["invited_by"], "Alex")
        self.assertIsNone(self.own(self.sam)["invited_by"])

    def test_without_apps_as_before(self):
        self.allow()
        anna = self.join(self.invite().json()["url"])
        self.assertIsNone(self.own(anna)["invited_by"])
        self.assertNotIn("invite", self.start(client=anna))

    def test_only_apps_that_are_there_and_allowed(self):
        machma = self.add("machma")
        self.allow()
        self.assertEqual(self.code(self.invite(999)), (404, "source_not_found"))
        response = self.invite(self.kochma, machma)
        self.assertEqual(self.code(response), (409, "app_invite_not_allowed"))
        self.assertEqual(response.json()["detail"]["params"]["app"], "machma")
        self.assertEqual(self.sam.post("/v1/admin/invitations", json={"source_ids": [machma]}).status_code, 403)

    def test_an_app_that_was_removed_in_between(self):
        self.allow()
        url = self.invite(self.kochma).json()["url"]
        self.alex.delete(f"/v1/admin/apps/{self.kochma}")
        self.join(url)
        self.assertEqual(self.rows(SourceInvite), [])


class ConnectInvitedTests(InviteTestCase):
    def test_the_link_is_fetched_with_the_admins_key_and_goes_behind_the_hash(self):
        anna = self.anna()
        response = self.begin(anna)
        asked = self.asked(response)
        self.assertEqual((asked["invite"], asked["name"], asked["username"]), (LINK, "Anna B.", "anna"))
        self.assertNotIn(LINK, response.json()["url"].split("#")[0])
        self.assertEqual(asked["scopes"], "read,shopping,kitchen")
        self.assertEqual(self.app.asked_by, ["ak_connected-key-1"])
        [request] = self.app.asked("POST", "/api/v1/connect/invitations")
        self.assertEqual((request.url.host, request.content), ("kochma.internal", b""))
        # Not even the key's last letters of the admin reach the person
        self.assertNotIn("connected-key", response.text)

    def test_connected_and_the_offer_is_over(self):
        anna = self.anna()
        self.app.challenge = (asked := self.asked(self.begin(anna)))["code_challenge"]
        read = self.finish(asked["state"], anna).json()
        self.assertEqual((read["connected"], read["invited_by"], read["may_invite"]), (True, None, False))
        self.assertEqual(self.rows(SourceInvite), [])
        self.assertNotIn("invite", self.asked(self.begin(anna)))

    def test_nobody_else_gets_a_link(self):
        self.anna()
        self.assertNotIn("invite", self.asked(self.begin(self.sam)))
        self.assertEqual(self.app.asked_by, [])

    def test_with_an_access_of_their_own_no_link_is_made(self):
        self.assertNotIn("invite", self.asked(self.begin(self.anna(), own_access=True)))
        self.assertEqual(self.app.asked_by, [])

    def test_only_a_few_times(self):
        anna = self.anna()
        for _ in range(source_invites.MAX_ATTEMPTS):
            self.assertEqual(self.begin(anna).status_code, 200)
        response = self.begin(anna)
        self.assertEqual(self.code(response), (409, "app_invite_unavailable"))
        self.assertEqual(response.json()["detail"]["params"], {"app": "kochma", "name": "Alex"})
        self.assertEqual(len(self.app.asked_by), source_invites.MAX_ATTEMPTS)
        # Their own access still works, and an admin can start it over
        self.assertEqual(self.begin(anna, own_access=True).status_code, 200)
        anna_id = anna.get("/v1/auth/me").json()["id"]
        self.alex.put(f"/v1/admin/users/{anna_id}/apps", json={"source_ids": [self.kochma]})
        self.assertEqual(self.begin(anna).status_code, 200)

    def test_the_next_link_takes_the_place_of_the_last(self):
        anna = self.anna()
        self.begin(anna)
        [kept] = self.rows(SourceInvite)
        self.assertNotIn(LINK, kept.link)
        self.app.invitation = httpx.Response(201, json={"token": "the-second-link-123456"})
        self.assertEqual(self.asked(self.begin(anna))["invite"], "the-second-link-123456")
        self.begin(anna)
        sent = [request.content for request in self.app.asked("POST", "/api/v1/connect/invitations")]
        self.assertEqual(sent[0], b"")
        self.assertEqual(
            [json.loads(body) for body in sent[1:]], [{"instead_of": LINK}, {"instead_of": "the-second-link-123456"}]
        )
        self.assertNotIn("link", anna.get("/v1/account/export.json").json()["app_invitations"][0])

    def test_who_came_in_already_logs_in_there(self):
        anna = self.anna()
        self.begin(anna)
        self.app.invitation = httpx.Response(409, json={"detail": {"code": "invite_used"}})
        response = self.begin(anna)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotIn("invite", self.asked(response))
        # Still invited, until the app is connected
        self.assertEqual(self.own(anna)["invited_by"], "Alex")

    def test_two_at_the_same_time_get_one_link(self):
        anna = self.anna()

        def another():
            with self.env.SessionLocal() as db:
                db.execute(update(SourceInvite).values(attempts=SourceInvite.attempts + 1))
                db.commit()

        self.app.meanwhile = another
        self.assertEqual(self.code(self.begin(anna)), (409, "app_invite_unavailable"))
        self.assertIsNone(self.rows(SourceInvite)[0].link)

    def test_only_for_a_while(self):
        anna = self.anna()
        with mock.patch.object(source_invites, "utcnow", return_value=utcnow() + timedelta(days=31)):
            self.assertIsNone(self.own(anna)["invited_by"])
            self.assertNotIn("invite", self.asked(self.begin(anna)))

    def test_the_app_says_no(self):
        anna = self.anna()
        for status, code in ((401, "token_invalid"), (403, "admin_only"), (429, "too_many_attempts")):
            self.app.invitation = httpx.Response(status, json={"detail": {"code": code}})
            self.assertEqual(self.code(self.begin(anna)), (409, "app_invite_unavailable"))

    def test_the_app_answers_nonsense_or_not_at_all(self):
        anna = self.anna()
        for body in ({"token": "x"}, {"token": "a b#c&d=e-1234567890"}, ["no"]):
            self.app.invitation = httpx.Response(201, json=body)
            self.assertEqual(self.code(self.begin(anna)), (502, "app_no_answer"))
        self.app.fail = httpx.ConnectError("down")
        self.assertEqual(self.code(self.begin(anna)), (502, "app_no_answer"))

    def test_only_as_long_as_the_admin_is_one(self):
        self.env.create_user("berta", role="admin")
        anna = self.anna()
        berta = self.env.client("berta")
        self.assertEqual(berta.patch(f"/v1/admin/users/{self.alex_id}", json={"role": "user"}).status_code, 200)
        self.assertEqual(self.code(self.begin(anna)), (409, "app_invite_unavailable"))
        self.assertEqual(self.app.asked_by, [])

    def test_only_as_long_as_the_admin_is_connected(self):
        anna = self.anna()
        self.alex.delete(f"/v1/account/keys/{self.kochma}")
        self.assertEqual(self.code(self.begin(anna)), (409, "app_invite_unavailable"))

    def test_a_key_by_hand_brings_nobody(self):
        pomale = self.add("pomale")
        self.alex.put(f"/v1/account/keys/{pomale}", json={"key": "pm_made-by-hand"})
        self.assertEqual(self.code(self.invite(pomale)), (409, "app_invite_not_allowed"))


class PersonAppsTests(InviteTestCase):
    def offer(self, *sources: int, client=None) -> httpx.Response:
        return (client or self.alex).put(f"/v1/admin/users/{self.sam_id}/apps", json={"source_ids": list(sources)})

    def test_offered_to_somebody_who_is_here_and_taken_back(self):
        self.allow()
        response = self.offer(self.kochma)
        self.assertEqual(response.json(), [{"source_id": self.kochma, "state": "invited"}])
        self.assertEqual(self.own(self.sam)["invited_by"], "Alex")
        self.assertEqual(self.offer().json(), [])
        self.assertIsNone(self.own(self.sam)["invited_by"])
        events = [event["event"] for event in self.alex.get("/v1/admin/security-log").json()["events"]]
        self.assertEqual(events[:2], ["admin.apps_offered", "admin.apps_offered"])

    def test_what_is_connected_stays(self):
        self.allow()
        self.connect()
        listed = self.alex.get(f"/v1/admin/users/{self.sam_id}/apps").json()
        self.assertEqual(listed, [{"source_id": self.kochma, "state": "connected"}])
        self.assertEqual(self.offer(self.kochma).json(), listed)
        self.assertEqual(self.offer().json(), listed)
        self.assertEqual(self.rows(SourceInvite), [])

    def test_not_what_the_admin_may_not(self):
        self.assertEqual(self.code(self.offer(self.kochma)), (409, "app_invite_not_allowed"))
        self.assertEqual(self.offer(self.kochma, client=self.sam).status_code, 403)
        self.assertEqual(self.sam.get(f"/v1/admin/users/{self.sam_id}/apps").status_code, 403)

    def test_gone_with_the_account(self):
        self.allow()
        self.offer(self.kochma)
        self.assertEqual(self.alex.delete(f"/v1/admin/users/{self.sam_id}").status_code, 204)
        self.assertEqual(self.rows(SourceInvite), [])

    def test_gone_with_the_admin_who_offered_it(self):
        self.allow()
        self.offer(self.kochma)
        self.env.create_user("berta", role="admin")
        response = self.env.client("berta").delete(f"/v1/admin/users/{self.alex_id}")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.rows(SourceInvite), [])
        self.assertIsNone(self.own(self.sam)["invited_by"])


if __name__ == "__main__":
    unittest.main()
