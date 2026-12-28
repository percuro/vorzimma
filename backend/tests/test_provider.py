"""This app as a login provider: the way of a sign-in, its rules one by one, and the apps' own client on top."""

import base64
import json
import unittest
from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qsl, urlencode, urlsplit

from fastapi.testclient import TestClient
from joserfc import jwt
from joserfc.jwk import KeySet

from app.config import OidcSettings
from app.models.provider import ProviderClient, ProviderGrant, ProviderKey
from app.models.source import Source
from app.models.user import User, UserSession
from app.services import provider_clients, provider_service, secret_box, signing_keys
from app.services.auth_service import utcnow
from app.services.oidc_client import OidcClient, OidcError, pkce_pair
from app.services.source_kinds import passes_login
from app.web import create_application
from tests.support import HEADERS, PASSWORD, TEST_ORIGIN, ApiTestEnvironment

BACK = "https://kochma.example.org/api/v1/auth/oidc/callback"
OTHER_BACK = "https://machma.example.org/api/v1/auth/oidc/callback"


def query_of(url: str) -> dict[str, str]:
    return dict(parse_qsl(urlsplit(url).query))


class App:
    """An app somebody signs in to: its registration, and its server, which has no cookies of anybody."""

    def __init__(self, test: "ProviderTestCase", made: dict):
        self.made = made
        self.client_id = made["client"]["client_id"]
        self.secret = made["client_secret"]
        self.back = made["client"]["redirect_uri"]
        self.server = TestClient(test.site, base_url=TEST_ORIGIN, follow_redirects=False)

    def ask(self, **changes) -> str:
        """The address `authorize` with a good request; None takes a parameter out."""
        self.verifier, challenge = pkce_pair()
        params = {
            "client_id": self.client_id,
            "redirect_uri": self.back,
            "response_type": "code",
            "scope": "openid profile email",
            "state": "state-1",
            "nonce": "nonce-1",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            **changes,
        }
        return "/api/v1/oauth/authorize?" + urlencode({k: v for k, v in params.items() if v is not None})

    def token(self, code: str, auth: tuple[str, str] | None | bool = True, **changes):
        form = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.back,
            "code_verifier": self.verifier,
            **changes,
        }
        return self.server.post(
            "/api/v1/oauth/token",
            data={k: v for k, v in form.items() if v is not None},
            auth=(self.client_id, self.secret) if auth is True else auth or None,
        )

    def userinfo(self, token: str):
        return self.server.get("/api/v1/oauth/userinfo", headers={"Authorization": f"Bearer {token}"})


class ProviderTestCase(unittest.TestCase):
    login_provider = "on"

    def setUp(self):
        self.env = ApiTestEnvironment()
        self.addCleanup(self.env.close)
        switch = mock.patch.dict("os.environ", {"LOGIN_PROVIDER": self.login_provider})
        switch.start()
        self.addCleanup(switch.stop)
        self.env.create_user("alex", display_name="Alex", role="admin")
        self.env.create_user("sam", display_name="Sam")
        self.site = create_application(None)
        self.admin = self.browser("alex")

    def browser(self, username: str | None = None) -> TestClient:
        client = TestClient(self.site, base_url=TEST_ORIGIN, headers=HEADERS, follow_redirects=False)
        if username:
            self.log_in(client, username)
        return client

    def log_in(self, client: TestClient, username: str) -> None:
        response = client.post("/api/v1/auth/login", json={"username": username, "password": PASSWORD})
        self.assertEqual(response.status_code, 200, response.text)

    def app(self, name="kochma", redirect_uri=BACK, **fields) -> App:
        response = self.admin.post("/api/v1/admin/clients", json={"name": name, "redirect_uri": redirect_uri, **fields})
        self.assertEqual(response.status_code, 201, response.text)
        return App(self, response.json())

    def goes_to(self, response) -> str:
        self.assertEqual(response.status_code, 303, response.text)
        self.assertEqual(response.headers["cache-control"], "no-store")
        return response.headers["location"]

    def code(self, browser: TestClient, app: App, **changes) -> str:
        target = self.goes_to(browser.get(app.ask(**changes)))
        self.assertTrue(target.startswith(app.back + "?"), target)
        return query_of(target)["code"]

    def signed_in(self, browser: TestClient, app: App, **changes) -> dict:
        response = app.token(self.code(browser, app, **changes))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def sealed(self, response) -> str:
        """The request, as the login page gets it."""
        page, _, fragment = self.goes_to(response).partition("#")
        self.assertEqual(page, f"{TEST_ORIGIN}/signin")
        name, _, value = fragment.partition("=")
        self.assertEqual(name, "request", fragment)
        return value

    def claims(self, id_token: str) -> dict:
        keys = KeySet.import_key_set(self.browser().get("/api/v1/oauth/jwks").json())
        return jwt.decode(id_token, keys, algorithms=["RS256"]).claims

    def later(self, **delta):
        return mock.patch.object(provider_service, "utcnow", lambda: utcnow() + timedelta(**delta))

    def db(self):
        db = self.env.SessionLocal()
        self.addCleanup(db.close)
        return db

    def events(self, name: str) -> list[dict]:
        found = self.admin.get("/api/v1/admin/security-log?limit=100").json()
        return [entry for entry in found["events"] if entry["event"] == name]


class SwitchedOffTest(ProviderTestCase):
    login_provider = ""

    def test_nothing_of_it_exists(self):
        for method, path in (
            ("GET", "/.well-known/openid-configuration"),
            ("GET", "/api/v1/oauth/authorize"),
            ("POST", "/api/v1/oauth/authorize"),
            ("GET", "/api/v1/oauth/continue"),
            ("POST", "/api/v1/oauth/token"),
            ("GET", "/api/v1/oauth/userinfo"),
            ("GET", "/api/v1/oauth/jwks"),
            ("GET", "/api/v1/admin/clients"),
        ):
            with self.subTest(path=path, method=method):
                response = self.admin.request(method, path)
                self.assertEqual(response.status_code, 404, response.text)
                self.assertEqual(response.json()["detail"]["code"], "provider_off")
        self.assertFalse(self.admin.get("/api/v1/meta").json()["login_provider"])
        self.assertEqual(self.db().query(ProviderKey).count(), 0)


class SignInTest(ProviderTestCase):
    def test_the_apps_own_client_accepts_what_it_gets(self):
        """The client every app of the suite brings along (oidc_client.py), against this provider."""
        made = self.app()
        self.assertTrue(self.admin.get("/api/v1/meta").json()["login_provider"])

        def transport(method, url, data, headers):
            self.assertTrue(url.startswith(TEST_ORIGIN + "/"), url)
            response = made.server.request(method, url, data=data, headers=headers)
            return response.status_code, response.content

        settings = OidcSettings(
            issuer=TEST_ORIGIN,
            client_id=made.client_id,
            client_secret=made.secret,
            scopes="openid profile email",
            label="vorzimma",
            auto_create=False,
        )
        client = OidcClient(settings, transport)
        sam = self.browser("sam")

        def sign_in(reauth=False, authenticated_after=None):
            verifier, challenge = pkce_pair()
            url = client.authorization_url(
                state="s", nonce="n", code_challenge=challenge, redirect_uri=BACK, reauth=reauth
            )
            target = self.goes_to(sam.get(url))
            if "/signin#" in target:
                self.log_in(sam, "sam")
                sealed = target.partition("#request=")[2]
                target = self.goes_to(sam.get("/api/v1/oauth/continue", params={"request": sealed}))
            answer = query_of(target)
            self.assertEqual(answer["state"], "s")
            return client.authenticate(
                code=answer["code"],
                code_verifier=verifier,
                nonce="n",
                redirect_uri=BACK,
                authenticated_after=authenticated_after,
            )

        first = sign_in()
        self.assertEqual((first.preferred_username, first.name, first.email), ("sam", "Sam", None))
        self.assertEqual(first.issuer, TEST_ORIGIN)
        # A confirmation in the app asks for the password again and gets the time of it
        again = sign_in(reauth=True, authenticated_after=utcnow().timestamp() - 5)
        self.assertEqual(again.subject, first.subject)
        with self.assertRaises(OidcError):
            client.authenticate(code="wrong", code_verifier=pkce_pair()[0], nonce="n", redirect_uri=BACK)

    def test_discovery_names_addresses_that_answer(self):
        document = self.browser().get("/.well-known/openid-configuration").json()
        self.assertEqual(document["issuer"], TEST_ORIGIN)
        for name in ("authorization_endpoint", "token_endpoint", "userinfo_endpoint", "jwks_uri"):
            self.assertTrue(document[name].startswith(f"{TEST_ORIGIN}/api/v1/oauth/"), name)
        self.assertEqual(document["response_types_supported"], ["code"])
        self.assertEqual(document["code_challenge_methods_supported"], ["S256"])
        self.assertEqual(self.browser().get(document["jwks_uri"]).status_code, 200)

    def test_a_logged_in_person_goes_straight_back(self):
        app = self.app()
        target = self.goes_to(self.browser("sam").get(app.ask()))
        answer = query_of(target)
        self.assertEqual(target.partition("?")[0], BACK)
        self.assertEqual((answer["state"], answer["iss"]), ("state-1", TEST_ORIGIN))
        # Without a state none comes back
        self.assertNotIn("state", query_of(self.goes_to(self.browser("sam").get(app.ask(state=None)))))

    def test_an_address_with_a_query_of_its_own_keeps_it(self):
        app = self.app(redirect_uri=f"{BACK}?from=vorzimma")
        answer = query_of(self.goes_to(self.browser("sam").get(app.ask())))
        self.assertEqual(answer["from"], "vorzimma")
        self.assertIn("code", answer)

    def test_first_the_login_then_back_to_the_app(self):
        app = self.app()
        browser = self.browser()
        sealed = self.sealed(browser.get(app.ask(login_hint="sam")))
        self.assertEqual(self.db().query(ProviderGrant).count(), 0)
        asked = browser.post("/api/v1/oauth/request", json={"request": sealed}).json()
        self.assertEqual(asked, {"app": "kochma", "ready": False, "login_hint": "sam"})
        # Going on without the login leads to the login page again
        self.sealed(browser.get("/api/v1/oauth/continue", params={"request": sealed}))
        self.log_in(browser, "sam")
        self.assertTrue(browser.post("/api/v1/oauth/request", json={"request": sealed}).json()["ready"])
        target = self.goes_to(browser.get("/api/v1/oauth/continue", params={"request": sealed}))
        self.assertEqual(query_of(target)["state"], "state-1")
        self.assertEqual(app.token(query_of(target)["code"]).status_code, 200)

    def test_the_request_as_a_form(self):
        """Another site sends the browser with POST: no header of ours, and no cookie of the session."""
        app = self.app()
        query = app.ask().partition("?")[2]
        stranger = TestClient(self.site, base_url=TEST_ORIGIN, follow_redirects=False)
        response = stranger.post(
            "/api/v1/oauth/authorize",
            content=query,
            headers={"Content-Type": "application/x-www-form-urlencoded", "Origin": "https://kochma.example.org"},
        )
        self.assertEqual(self.goes_to(response), f"{TEST_ORIGIN}/api/v1/oauth/authorize?{query}")
        for bad in ("a b", "x=1\r\nSet-Cookie: a=b", "ä=1", "a=" + "x" * 5000):
            response = stranger.post("/api/v1/oauth/authorize", content=bad.encode())
            self.assertEqual(self.goes_to(response), f"{TEST_ORIGIN}/signin#error=signin_request_invalid")

    def test_the_question_of_the_login_page_is_for_the_page_only(self):
        app = self.app()
        sealed = self.sealed(self.browser().get(app.ask()))
        stranger = TestClient(self.site, base_url=TEST_ORIGIN)
        response = stranger.post("/api/v1/oauth/request", json={"request": sealed})
        self.assertEqual(response.json()["detail"]["code"], "csrf_rejected")


class RequestRulesTest(ProviderTestCase):
    def setUp(self):
        super().setUp()
        self.kochma = self.app()
        self.sam = self.browser("sam")

    def test_an_unknown_app_or_address_gets_nothing(self):
        for changes, code in (
            ({"client_id": "nobody"}, "signin_unknown_app"),
            ({"client_id": None}, "signin_unknown_app"),
            ({"redirect_uri": None}, "signin_wrong_address"),
            ({"redirect_uri": BACK + "/"}, "signin_wrong_address"),
            ({"redirect_uri": BACK + "?x=1"}, "signin_wrong_address"),
            ({"redirect_uri": BACK.replace("https", "http")}, "signin_wrong_address"),
            ({"redirect_uri": BACK.replace("kochma", "KOCHMA")}, "signin_wrong_address"),
            ({"redirect_uri": "https://evil.example.org/"}, "signin_wrong_address"),
        ):
            with self.subTest(changes=changes):
                target = self.goes_to(self.sam.get(self.kochma.ask(**changes)))
                self.assertEqual(target, f"{TEST_ORIGIN}/signin#error={code}")
        twice = self.kochma.ask() + "&" + urlencode({"redirect_uri": "https://evil.example.org/"})
        self.assertTrue(self.goes_to(self.sam.get(twice)).endswith("#error=signin_wrong_address"))
        twice = self.kochma.ask() + "&client_id=other"
        self.assertTrue(self.goes_to(self.sam.get(twice)).endswith("#error=signin_unknown_app"))
        self.assertTrue(
            self.goes_to(self.sam.get(self.kochma.ask(state="x" * 5000))).endswith("#error=signin_request_invalid")
        )
        self.assertEqual(self.db().query(ProviderGrant).count(), 0)

    def test_what_is_wrong_with_the_request_goes_back_to_the_app(self):
        for changes, error in (
            ({"response_type": None}, "invalid_request"),
            ({"response_type": "token"}, "unsupported_response_type"),
            ({"response_type": "code id_token"}, "unsupported_response_type"),
            ({"response_mode": "fragment"}, "invalid_request"),
            ({"scope": "profile"}, "invalid_scope"),
            ({"scope": None}, "invalid_scope"),
            ({"code_challenge": None, "code_challenge_method": None}, "invalid_request"),
            ({"code_challenge": None}, "invalid_request"),
            ({"code_challenge_method": None}, "invalid_request"),
            ({"code_challenge_method": "plain"}, "invalid_request"),
            ({"code_challenge": "short"}, "invalid_request"),
            ({"nonce": "n" * 501}, "invalid_request"),
            ({"prompt": "none login"}, "invalid_request"),
            ({"prompt": "create"}, "invalid_request"),
            ({"max_age": "soon"}, "invalid_request"),
            ({"max_age": "-1"}, "invalid_request"),
            ({"request": "eyJ"}, "request_not_supported"),
            ({"request_uri": "https://evil.example.org/r"}, "request_uri_not_supported"),
            ({"registration": "{}"}, "registration_not_supported"),
            ({"id_token_hint": "nonsense"}, "invalid_request"),
        ):
            with self.subTest(changes=changes):
                target = self.goes_to(self.sam.get(self.kochma.ask(**changes)))
                self.assertTrue(target.startswith(BACK + "?"), target)
                answer = query_of(target)
                self.assertEqual((answer["error"], answer["state"]), (error, "state-1"))
                self.assertNotIn("code", answer)
        twice = query_of(self.goes_to(self.sam.get(self.kochma.ask() + "&nonce=other")))
        self.assertEqual(twice["error"], "invalid_request")

    def test_an_unknown_scope_is_left_out(self):
        tokens = self.signed_in(self.sam, self.kochma, scope="openid groups offline_access email")
        self.assertEqual(tokens["scope"], "openid email")
        self.assertNotIn("refresh_token", tokens)

    def test_prompt_none_never_shows_a_page(self):
        answer = query_of(self.goes_to(self.browser().get(self.kochma.ask(prompt="none"))))
        self.assertEqual((answer["error"], answer["state"]), ("login_required", "state-1"))
        self.assertIn("code", query_of(self.goes_to(self.sam.get(self.kochma.ask(prompt="none")))))
        with self.later(minutes=10):
            url = self.kochma.ask(prompt="none", max_age="60")
            self.assertEqual(query_of(self.goes_to(self.sam.get(url)))["error"], "login_required")

    def test_prompt_login_asks_even_who_is_logged_in(self):
        for prompt in ("login", "consent", "select_account", "login consent"):
            with self.subTest(prompt=prompt):
                sealed = self.sealed(self.sam.get(self.kochma.ask(prompt=prompt)))
                self.assertFalse(self.sam.post("/api/v1/oauth/request", json={"request": sealed}).json()["ready"])
                # Not without a new login
                sealed = self.sealed(self.sam.get("/api/v1/oauth/continue", params={"request": sealed}))
                self.log_in(self.sam, "sam")
                target = self.goes_to(self.sam.get("/api/v1/oauth/continue", params={"request": sealed}))
                self.assertIn("code", query_of(target))

    def test_max_age(self):
        self.assertIn("code", query_of(self.goes_to(self.sam.get(self.kochma.ask(max_age="60")))))
        with self.later(minutes=2):
            self.assertIn("code", query_of(self.goes_to(self.sam.get(self.kochma.ask(max_age="600")))))
            self.sealed(self.sam.get(self.kochma.ask(max_age="60")))

    def test_a_login_that_nobody_was_asked_for_does_not_count_as_one(self):
        """Through another provider without its asking anew (test_oidc_flows.py): the session says so."""
        db = self.db()
        db.query(UserSession).update({"proven": False})
        db.commit()
        # Good enough for going on to an app
        self.assertIn("code", query_of(self.goes_to(self.sam.get(self.kochma.ask()))))
        # But not where the app wants to know that the person is there now
        for wish in ({"prompt": "login"}, {"max_age": "600"}):
            with self.subTest(wish=wish):
                sealed = self.sealed(self.sam.get(self.kochma.ask(**wish)))
                self.assertFalse(self.sam.post("/api/v1/oauth/request", json={"request": sealed}).json()["ready"])
                self.sealed(self.sam.get("/api/v1/oauth/continue", params={"request": sealed}))
        self.assertEqual(
            query_of(self.goes_to(self.sam.get(self.kochma.ask(prompt="none", max_age="600"))))["error"],
            "login_required",
        )
        # The password proves it
        self.log_in(self.sam, "sam")
        self.assertIn("code", query_of(self.goes_to(self.sam.get(self.kochma.ask(max_age="600")))))

    def test_a_request_is_not_kept_for_long_and_not_made_up(self):
        sealed = self.sealed(self.browser().get(self.kochma.ask()))
        with self.later(hours=1, seconds=5):
            target = self.goes_to(self.sam.get("/api/v1/oauth/continue", params={"request": sealed}))
            self.assertEqual(target, f"{TEST_ORIGIN}/signin#error=signin_expired")
            response = self.sam.post("/api/v1/oauth/request", json={"request": sealed})
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (400, "signin_expired"))
        # An app's key is sealed the same way, and is no request
        for wrong in ("", "nonsense", secret_box.seal("ak_12345"), secret_box.seal('{"a": 1}'), secret_box.seal("{")):
            with self.subTest(wrong=wrong[:10]):
                target = self.goes_to(self.sam.get("/api/v1/oauth/continue", params={"request": wrong}))
                self.assertEqual(target, f"{TEST_ORIGIN}/signin#error=signin_request_invalid")

    def test_an_app_that_was_removed_meanwhile(self):
        sealed = self.sealed(self.browser().get(self.kochma.ask()))
        code = self.code(self.sam, self.kochma)
        self.admin.delete(f"/api/v1/admin/clients/{self.kochma.made['client']['id']}")
        target = self.goes_to(self.sam.get("/api/v1/oauth/continue", params={"request": sealed}))
        self.assertEqual(target, f"{TEST_ORIGIN}/signin#error=signin_unknown_app")
        self.assertEqual(self.kochma.token(code).status_code, 401)

    def test_the_account_the_app_expects(self):
        hint = self.signed_in(self.sam, self.kochma)["id_token"]
        for prompt in (None, "none"):
            self.assertIn(
                "code", query_of(self.goes_to(self.sam.get(self.kochma.ask(id_token_hint=hint, prompt=prompt))))
            )
        url = self.kochma.ask(id_token_hint=hint, prompt="none")
        self.assertEqual(query_of(self.goes_to(self.admin.get(url)))["error"], "login_required")
        # Somebody else is here: the login page, and whoever logs in there must be the one
        sealed = self.sealed(self.admin.get(self.kochma.ask(id_token_hint=hint)))
        self.log_in(self.admin, "alex")
        target = self.goes_to(self.admin.get("/api/v1/oauth/continue", params={"request": sealed}))
        self.assertEqual(query_of(target)["error"], "login_required")
        other = self.browser("alex")
        sealed = self.sealed(other.get(self.kochma.ask(id_token_hint=hint)))
        self.log_in(other, "sam")
        self.assertIn("code", query_of(self.goes_to(other.get("/api/v1/oauth/continue", params={"request": sealed}))))


class CodeRulesTest(ProviderTestCase):
    def setUp(self):
        super().setUp()
        self.kochma = self.app()
        self.sam = self.browser("sam")

    def refused(self, response, error="invalid_grant", status=400):
        self.assertEqual((response.status_code, response.json()["error"]), (status, error), response.text)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertNotIn("id_token", response.json())

    def test_a_code_is_good_once_and_the_second_try_ends_the_first(self):
        code = self.code(self.sam, self.kochma)
        token = self.kochma.token(code).json()["access_token"]
        self.assertEqual(self.kochma.userinfo(token).status_code, 200)
        self.refused(self.kochma.token(code))
        self.assertEqual(self.kochma.userinfo(token).status_code, 401)

    def test_a_code_is_good_for_a_minute(self):
        code = self.code(self.sam, self.kochma)
        with self.later(seconds=61):
            self.refused(self.kochma.token(code))

    def test_a_code_belongs_to_one_app(self):
        machma = self.app("machma", OTHER_BACK)
        code = self.code(self.sam, self.kochma)
        machma.verifier = self.kochma.verifier
        self.refused(machma.token(code, redirect_uri=BACK))
        # Whoever tried it: the code is burnt
        self.refused(self.kochma.token(code))

    def test_a_code_belongs_to_one_address(self):
        code = self.code(self.sam, self.kochma)
        self.refused(self.kochma.token(code, redirect_uri=OTHER_BACK))
        code = self.code(self.sam, self.kochma)
        self.refused(self.kochma.token(code, redirect_uri=None), "invalid_request")

    def test_a_code_belongs_to_one_pkce_secret(self):
        for verifier in (pkce_pair()[0], None, "short", "x" * 129, "ä" * 50):
            with self.subTest(verifier=verifier):
                code = self.code(self.sam, self.kochma)
                self.refused(self.kochma.token(code, code_verifier=verifier))
                self.refused(self.kochma.token(code))

    def test_an_app_without_pkce(self):
        old = self.app("old", "https://old.example.org/back", requires_pkce=False)
        code = self.code(self.sam, old, code_challenge=None, code_challenge_method=None)
        self.assertEqual(old.token(code, code_verifier=None).status_code, 200)
        # A secret nobody announced: the challenge was taken out on the way
        code = self.code(self.sam, old, code_challenge=None, code_challenge_method=None)
        self.refused(old.token(code))
        # Whoever does announce one has to bring it
        self.refused(old.token(self.code(self.sam, old), code_verifier=None))

    def test_a_code_ends_with_the_session_and_with_the_account(self):
        code = self.code(self.sam, self.kochma)
        token = self.signed_in(self.sam, self.kochma)["access_token"]
        self.assertEqual(self.sam.post("/api/v1/auth/logout").status_code, 204)
        self.refused(self.kochma.token(code))
        self.assertEqual(self.kochma.userinfo(token).status_code, 401)

    def test_a_blocked_account(self):
        code = self.code(self.sam, self.kochma)
        db = self.db()
        db.query(User).filter_by(username="sam").update({"is_active": False})
        db.commit()
        self.refused(self.kochma.token(code))

    def test_what_the_token_address_wants(self):
        code = self.code(self.sam, self.kochma)
        self.refused(self.kochma.token(code, grant_type=None), "invalid_request")
        self.refused(self.kochma.token(code, grant_type="password"), "unsupported_grant_type")
        self.refused(self.kochma.token(code, grant_type="refresh_token"), "unsupported_grant_type")
        self.refused(self.kochma.token(None), "invalid_request")
        auth = (self.kochma.client_id, self.kochma.secret)
        body = {"grant_type": "authorization_code", "code": code}
        self.refused(self.kochma.server.post("/api/v1/oauth/token", json=body, auth=auth), "invalid_request")
        form = {"Content-Type": "application/x-www-form-urlencoded"}
        twice = f"grant_type=authorization_code&code={code}&code=other"
        response = self.kochma.server.post("/api/v1/oauth/token", content=twice, headers=form, auth=auth)
        self.refused(response, "invalid_request")
        self.assertEqual(self.kochma.server.get("/api/v1/oauth/token").status_code, 405)
        # None of it has touched the code
        self.assertEqual(self.kochma.token(code).status_code, 200)

    def test_the_apps_secret(self):
        def body(**changes):
            return self.kochma.token(self.code(self.sam, self.kochma), auth=None, **changes)

        good = {"client_id": self.kochma.client_id, "client_secret": self.kochma.secret}
        self.assertEqual(body(**good).status_code, 200)
        for wrong in (
            {},
            {"client_id": self.kochma.client_id},
            {**good, "client_secret": "x"},
            {**good, "client_id": "nobody"},
            {**good, "client_secret": self.kochma.secret + "ä"},
        ):
            with self.subTest(wrong=wrong):
                response = body(**wrong)
                self.refused(response, "invalid_client", 401)
                self.assertTrue(response.headers["www-authenticate"].startswith("Basic"))
        code = self.code(self.sam, self.kochma)
        self.refused(self.kochma.token(code, auth=(self.kochma.client_id, "x")), "invalid_client", 401)
        self.refused(self.kochma.token(code, client_secret=self.kochma.secret), "invalid_request")
        self.refused(self.kochma.token(code, client_id="other"), "invalid_request")
        for header in ("Basic", "Basic %%%", "Basic " + base64.b64encode(b"nocolon").decode(), "Bearer x"):
            response = self.kochma.server.post(
                "/api/v1/oauth/token", data={"grant_type": "authorization_code"}, headers={"Authorization": header}
            )
            self.refused(response, "invalid_client", 401)
        self.assertEqual(self.kochma.token(code).status_code, 200)

    def test_guessing_a_secret_comes_to_an_end(self):
        code = self.code(self.sam, self.kochma)
        answers = [self.kochma.token(code, auth=(self.kochma.client_id, "x")) for _ in range(21)]
        self.assertEqual([answer.status_code for answer in answers], [401] * 20 + [429])
        self.assertEqual(answers[-1].json()["error"], "temporarily_unavailable")
        self.assertIn("retry-after", answers[-1].headers)
        # Also for the right one, from there; the name of the limiter is in the log
        self.assertEqual(self.kochma.token(code).status_code, 429)
        blocked = self.admin.get("/api/v1/admin/security-log?limit=100").json()["events"]
        self.assertIn("provider", json.dumps(blocked))


class AnswerTest(ProviderTestCase):
    def setUp(self):
        super().setUp()
        self.kochma = self.app()
        self.sam = self.browser("sam")

    def test_the_id_token(self):
        tokens = self.signed_in(self.sam, self.kochma)
        self.assertEqual((tokens["token_type"], tokens["expires_in"]), ("Bearer", 600))
        claims = self.claims(tokens["id_token"])
        self.assertEqual(
            set(claims),
            {"iss", "sub", "aud", "iat", "exp", "auth_time", "nonce", "at_hash"},
            "nothing about the person",
        )
        self.assertEqual(
            (claims["iss"], claims["aud"], claims["nonce"]), (TEST_ORIGIN, self.kochma.client_id, "nonce-1")
        )
        self.assertEqual(claims["exp"] - claims["iat"], 600)
        self.assertNotIn("nonce", self.claims(self.signed_in(self.sam, self.kochma, nonce=None)["id_token"]))

    def test_an_account_has_one_name_everywhere_that_says_nothing(self):
        machma = self.app("machma", OTHER_BACK)
        subject = self.claims(self.signed_in(self.sam, self.kochma)["id_token"])["sub"]
        self.assertEqual(self.claims(self.signed_in(self.sam, machma)["id_token"])["sub"], subject)
        self.assertNotEqual(self.claims(self.signed_in(self.admin, machma)["id_token"])["sub"], subject)
        self.assertRegex(subject, r"^[0-9a-f-]{36}$")

    def test_userinfo_tells_what_was_asked_for(self):
        db = self.db()
        db.query(User).filter_by(username="sam").update({"email": "sam@example.org", "locale": "de"})
        db.commit()
        everything = self.kochma.userinfo(self.signed_in(self.sam, self.kochma)["access_token"]).json()
        subject = everything.pop("sub")
        self.assertEqual(
            everything,
            {
                "name": "Sam",
                "preferred_username": "sam",
                "locale": "de",
                "email": "sam@example.org",
                "email_verified": True,
            },
        )
        little = self.signed_in(self.sam, self.kochma, scope="openid")["access_token"]
        self.assertEqual(self.kochma.userinfo(little).json(), {"sub": subject})

    def test_the_access_token(self):
        token = self.signed_in(self.sam, self.kochma)["access_token"]
        server = self.kochma.server
        url = "/api/v1/oauth/userinfo"
        self.assertEqual(server.post(url, headers={"Authorization": f"Bearer {token}"}).status_code, 200)
        self.assertEqual(server.post(url, data={"access_token": token}).status_code, 200)
        both = server.post(url, data={"access_token": token}, headers={"Authorization": f"Bearer {token}"})
        self.assertEqual((both.status_code, both.json()["error"]), (400, "invalid_request"))
        for response in (
            server.get(url),
            server.get(url, params={"access_token": token}),
            self.kochma.userinfo("wrong"),
            server.get(url, headers={"Authorization": f"Basic {token}"}),
        ):
            self.assertEqual(response.status_code, 401)
            self.assertTrue(response.headers["www-authenticate"].startswith("Bearer"))
        # It opens nothing else here
        for path in ("/api/v1/auth/me", "/api/v1/today"):
            self.assertEqual(server.get(path, headers={"Authorization": f"Bearer {token}"}).status_code, 401)
        with self.later(minutes=10, seconds=1):
            self.assertEqual(self.kochma.userinfo(token).status_code, 401)

    def test_nothing_that_opens_anything_is_stored(self):
        code = self.code(self.sam, self.kochma)
        token = self.kochma.token(code).json()["access_token"]
        db = self.db()
        grant = db.query(ProviderGrant).one()
        key = db.query(ProviderKey).one()
        stored = [str(getattr(row, column.key)) for row in (grant, key) for column in row.__table__.columns]
        stored += [str(getattr(db.query(ProviderClient).one(), c.key)) for c in ProviderClient.__table__.columns]
        for secret in (code, token, self.kochma.secret):
            self.assertNotIn(secret, stored)
        self.assertNotIn('"d"', key.secret)

    def test_old_sign_ins_are_cleared_away(self):
        self.signed_in(self.sam, self.kochma)
        self.code(self.sam, self.kochma)
        with self.later(minutes=11):
            self.code(self.sam, self.kochma)
        self.assertEqual(self.db().query(ProviderGrant).count(), 1)

    def test_the_keys(self):
        [key] = self.browser().get("/api/v1/oauth/jwks").json()["keys"]
        self.assertEqual((key["kty"], key["alg"], key["use"]), ("RSA", "RS256", "sig"))
        self.assertFalse({"d", "p", "q", "dp", "dq", "qi"} & set(key), "the private half")
        token = self.signed_in(self.sam, self.kochma)["id_token"]
        header = json.loads(base64.urlsafe_b64decode(token.split(".")[0] + "=="))
        self.assertEqual((header["alg"], header["kid"]), ("RS256", key["kid"]))
        db = self.db()
        new = signing_keys.replace(db)
        self.assertNotEqual(new.kid, key["kid"])
        self.assertEqual([entry["kid"] for entry in signing_keys.public(db)["keys"]], [new.kid])
        # An old ID token names nobody any more
        target = self.goes_to(self.sam.get(self.kochma.ask(id_token_hint=token)))
        self.assertEqual(query_of(target)["error"], "invalid_request")
        # SECRETS_KEY has changed: the key cannot be read, a new one takes its place
        with mock.patch.dict("os.environ", {"SECRETS_KEY": base64.urlsafe_b64encode(b"o" * 32).decode()}):
            self.assertNotEqual(signing_keys.current(db).kid, new.kid)
            self.assertEqual(db.query(ProviderKey).count(), 1)

    def test_the_log_and_the_last_sign_in(self):
        self.assertIsNone(self.admin.get("/api/v1/admin/clients").json()[0]["last_used_at"])
        self.signed_in(self.sam, self.kochma)
        self.assertIsNotNone(self.admin.get("/api/v1/admin/clients").json()[0]["last_used_at"])
        [event] = self.events("provider.signed_in")
        self.assertEqual(event["details"], {"app": "kochma"})

    def test_an_account_that_is_deleted(self):
        self.signed_in(self.sam, self.kochma)
        db = self.db()
        subject = db.query(User).filter_by(username="sam").one().subject
        export = self.sam.get("/api/v1/account/export.json").json()
        self.assertIn(subject, json.dumps(export))
        response = self.sam.request("DELETE", "/api/v1/account", json={"password": PASSWORD})
        self.assertLess(response.status_code, 300, response.text)
        db.expire_all()
        self.assertEqual(db.query(ProviderGrant).count(), 0)
        self.assertEqual(db.query(User).filter_by(subject=subject).count(), 0)


class ClientsTest(ProviderTestCase):
    URL = "/api/v1/admin/clients"

    def source(self, kind="kochma", url="https://kochma.example.org") -> int:
        response = self.admin.post("/api/v1/admin/apps", json={"kind": kind, "name": kind, "public_url": url})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["id"]

    def refused(self, response, status, code):
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (status, code), response.text)

    def test_one_of_the_apps(self):
        source_id = self.source()
        made = self.admin.post(self.URL, json={"source_id": source_id}).json()
        self.assertEqual(made["issuer"], TEST_ORIGIN)
        client = made["client"]
        self.assertEqual((client["name"], client["redirect_uri"], client["source_id"]), ("kochma", BACK, source_id))
        self.assertTrue(client["requires_pkce"])
        self.assertNotIn(made["client_secret"], self.admin.get(self.URL).text)
        self.refused(self.admin.post(self.URL, json={"source_id": source_id}), 409, "client_exists")
        self.refused(self.admin.post(self.URL, json={"source_id": 99}), 404, "source_not_found")
        # The app moves, and the way back with it
        self.admin.patch(f"/api/v1/admin/apps/{source_id}", json={"public_url": "https://essen.example.org"})
        [client] = self.admin.get(self.URL).json()
        self.assertEqual(client["redirect_uri"], "https://essen.example.org" + provider_clients.CALLBACK)
        # Not one that was entered by hand
        self.admin.patch(f"{self.URL}/{client['id']}", json={"redirect_uri": "https://own.example.org/back"})
        self.admin.patch(f"/api/v1/admin/apps/{source_id}", json={"public_url": "https://kochma.example.org"})
        [client] = self.admin.get(self.URL).json()
        self.assertEqual(client["redirect_uri"], "https://own.example.org/back")
        # The app leaves the overview: people go on signing in to it
        self.assertLess(self.admin.delete(f"/api/v1/admin/apps/{source_id}").status_code, 300)
        [client] = self.admin.get(self.URL).json()
        self.assertIsNone(client["source_id"])

    def test_the_overview_leads_by_way_of_the_login_once_somebody_has_used_it(self):
        source_id = self.source()
        app = App(self, self.admin.post(self.URL, json={"source_id": source_id}).json())
        db = self.db()
        sam = db.query(User).filter_by(username="sam").one()
        self.assertFalse(passes_login(db.get(Source, source_id), sam))
        self.signed_in(self.browser("sam"), app)
        db.expire_all()
        self.assertTrue(passes_login(db.get(Source, source_id), sam))
        with mock.patch.dict("os.environ", {"LOGIN_PROVIDER": ""}):
            self.assertFalse(passes_login(db.get(Source, source_id), sam))

    def test_any_other_app(self):
        for fields in (
            {},
            {"name": "x"},
            {"redirect_uri": BACK},
            {"name": " ", "redirect_uri": BACK},
            {"name": "x", "redirect_uri": "kochma.example.org"},
            {"name": "x", "redirect_uri": "javascript:alert(1)"},
            {"name": "x", "redirect_uri": BACK + "#part"},
            {"name": "x", "redirect_uri": "https://me:pw@kochma.example.org/"},
            {"name": "x", "redirect_uri": "https://kochma.example.org/a b"},
            {"name": "x", "redirect_uri": "https://kochma.example.org:port/"},
        ):
            with self.subTest(fields=fields):
                self.assertEqual(self.admin.post(self.URL, json=fields).status_code, 422)
        self.app("Fotos", "https://fotos.example.org/back")
        self.assertEqual([entry["name"] for entry in self.admin.get(self.URL).json()], ["Fotos"])

    def test_change_renew_and_remove(self):
        app = self.app()
        sam = self.browser("sam")
        url = f"{self.URL}/{app.made['client']['id']}"
        self.assertEqual(self.admin.patch(url, json={"name": "Essen"}).json()["name"], "Essen")
        old = app.secret
        made = self.admin.post(f"{url}/secret").json()
        self.assertEqual(made["client"]["client_id"], app.client_id)
        self.assertNotEqual(made["client_secret"], old)
        self.assertEqual(app.token(self.code(sam, app)).status_code, 401)
        app.secret = made["client_secret"]
        self.assertEqual(app.token(self.code(sam, app)).status_code, 200)
        self.assertEqual(self.admin.delete(url).status_code, 204)
        self.refused(self.admin.delete(url), 404, "client_not_found")
        self.refused(self.admin.patch(url, json={"name": "x"}), 404, "client_not_found")
        self.assertEqual(self.db().query(ProviderGrant).count(), 0)
        for event in ("client_added", "client_changed", "client_secret", "client_removed"):
            self.assertEqual(len(self.events(f"provider.{event}")), 1, event)

    def test_only_so_many(self):
        with mock.patch.object(provider_clients, "MAX_CLIENTS", 1):
            self.app()
            response = self.admin.post(self.URL, json={"name": "x", "redirect_uri": OTHER_BACK})
            self.refused(response, 409, "clients_full")

    def test_only_admins(self):
        app = self.app()
        url = f"{self.URL}/{app.made['client']['id']}"
        for browser, status in ((self.browser("sam"), 403), (self.browser(), 401)):
            for method, path, body in (
                ("GET", self.URL, None),
                ("POST", self.URL, {"name": "x", "redirect_uri": BACK}),
                ("PATCH", url, {"redirect_uri": "https://evil.example.org/"}),
                ("POST", f"{url}/secret", None),
                ("DELETE", url, None),
            ):
                with self.subTest(method=method, status=status):
                    self.assertEqual(browser.request(method, path, json=body).status_code, status)


if __name__ == "__main__":
    unittest.main()
