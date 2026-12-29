"""What others build on stays as it is until 2.0 (docs/self-hosting.md, "What stays until 2.0").

The baseline tests/fixtures/openapi-1.0.json is written with scripts/openapi_stable.py. It may be
rewritten until 1.0.0 is published; from then on it stays. If a test here fails, the change locks
people out of the apps that use this login, breaks a monitoring or a connection: make it additive
instead.
"""

import copy
import json
import re
import unittest
from pathlib import Path

from app.api.contract import INTERNAL_NOTE, STABILITY_KEY, STABLE_ROUTES, breaking_changes, stable_schema
from app.main import app
from app.services.provider_service import discovery
from tests.support import ApiTestEnvironment

BASELINE = Path(__file__).parent / "fixtures" / "openapi-1.0.json"
ROOT = Path(__file__).resolve().parents[2]
TOKEN = "/v1/oauth/token"
# What an app may have built in when it was registered here
DISCOVERY = {
    "authorization_endpoint": "/api/v1/oauth/authorize",
    "token_endpoint": "/api/v1/oauth/token",
    "userinfo_endpoint": "/api/v1/oauth/userinfo",
    "jwks_uri": "/api/v1/oauth/jwks",
}
SETTINGS = {
    *("PUBLIC_URL", "SECRETS_KEY", "SECRETS_KEY_FILE", "DATABASE_URL", "REGISTRATION", "LOGIN_PROVIDER"),
    *("OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "OIDC_CLIENT_SECRET_FILE", "OIDC_LABEL", "OIDC_SCOPES"),
    *("MAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_SECURITY", "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_PASSWORD_FILE"),
    *("TOMORROW_FROM_HOUR", "COOKIE_SECURE", "COOKIE_SAMESITE", "CORS_ORIGINS"),
}


def current() -> dict:
    return stable_schema(app.openapi())


class ApiContractTest(unittest.TestCase):
    def test_the_stable_api_is_compatible_with_the_baseline(self):
        baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
        self.assertEqual(breaking_changes(baseline, current()), [])

    def test_every_operation_is_marked_stable_or_internal(self):
        stable = set()
        for path, operations in app.openapi()["paths"].items():
            for method, operation in operations.items():
                marker = operation[STABILITY_KEY]
                self.assertIn(marker, ("stable", "internal"), (method, path))
                if marker == "stable":
                    stable.add((method.upper(), path))
                else:
                    self.assertIn(INTERNAL_NOTE, operation["description"], (method, path))
        self.assertEqual(stable, set(STABLE_ROUTES))

    def test_the_login_for_other_apps_keeps_its_addresses_and_what_it_can_do(self):
        env = ApiTestEnvironment()
        self.addCleanup(env.close)
        found = discovery()
        for name, path in DISCOVERY.items():
            self.assertEqual(found[name], found["issuer"] + path)
            self.assertIn(path.removeprefix("/api"), current()["paths"])
        self.assertLessEqual({"openid", "profile", "email"}, set(found["scopes_supported"]))
        self.assertLessEqual({"code"}, set(found["response_types_supported"]))
        self.assertLessEqual({"S256"}, set(found["code_challenge_methods_supported"]))
        self.assertLessEqual({"RS256"}, set(found["id_token_signing_alg_values_supported"]))
        self.assertLessEqual(
            {"client_secret_basic", "client_secret_post"}, set(found["token_endpoint_auth_methods_supported"])
        )
        self.assertLessEqual(
            {"sub", "name", "preferred_username", "locale", "email", "email_verified"}, set(found["claims_supported"])
        )

    def test_the_settings_keep_their_names(self):
        documented = (ROOT / "docs" / "configuration.md").read_text(encoding="utf-8")
        source = (ROOT / "backend" / "app" / "config.py").read_text(encoding="utf-8")
        for name in sorted(SETTINGS):
            self.assertRegex(documented, rf"`{name}`")
            self.assertTrue(re.search(rf'"{name}"', source), name)


class BreakingChangesTest(unittest.TestCase):
    """The checker itself: breaks are found, additions are not."""

    def setUp(self):
        self.base = current()

    def changed(self, mutate) -> list[str]:
        schema = copy.deepcopy(self.base)
        mutate(schema)
        return breaking_changes(self.base, schema)

    def test_no_change_no_problem(self):
        self.assertEqual(breaking_changes(self.base, copy.deepcopy(self.base)), [])

    def test_additions_are_allowed(self):
        def add(schema):
            schema["paths"]["/v1/oauth/revoke"] = {"post": {"responses": {"200": {}}}}

        self.assertEqual(self.changed(add), [])

    def test_removed_operation(self):
        self.assertEqual(self.changed(lambda s: s["paths"][TOKEN].pop("post")), [f"POST {TOKEN}: removed"])

    def test_new_required_parameter(self):
        def require(schema):
            schema["paths"]["/health"]["get"]["parameters"] = [
                {"in": "query", "name": "deep", "required": True, "schema": {"type": "boolean"}}
            ]

        self.assertEqual(self.changed(require), ["GET /health: parameter deep (query) is now required"])


if __name__ == "__main__":
    unittest.main()
