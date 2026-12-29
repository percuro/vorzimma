"""Test environment: in-memory SQLite, fixed clock, TestClients with logged-in users, apps faked."""

from datetime import date
from unittest import mock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.api.dependencies.clock import FixedClock, get_clock
from app.api.routers.auth import register_rate_limiter
from app.api.routers.setup import setup_rate_limiter
from app.db.database import Base, configure_sqlite, get_db
from app.main import app
from app.models.user import OidcIdentity, User
from app.repositories.auth_repository import AuthRepository
from app.services import app_state, today_service
from app.services.auth_service import AuthService
from app.services.display_service import display_rate_limiter
from app.services.invitation_service import invitation_rate_limiter, reset_account_limiter, reset_ip_limiter
from app.services.login_rate_limiter import login_rate_limiter
from app.services.mail import account_mail_limiter
from app.services.oidc_service import oidc_rate_limiter
from app.services.provider_service import provider_rate_limiter

PASSWORD = "sicheres-passwort-123"
TEST_ORIGIN = "http://localhost:5173"
TEST_SECRETS_KEY = "dGVzdC1rZXktb2YtMzItYnl0ZXMtZm9yLWZlcm5ldCE="
# Independent of the surrounding environment (e.g. docker compose run with production
# values): CSRF on, allowed origin = the test clients' origin, default time zone.
TEST_ENV = {
    "PUBLIC_URL": TEST_ORIGIN,
    "CSRF_PROTECTION": "true",
    "COOKIE_SECURE": "false",
    "CORS_ORIGINS": "",
    "DEFAULT_TIMEZONE": "",
    "TOMORROW_FROM_HOUR": "",
    # E-mail off unless a test turns it on (MailOutbox)
    "MAIL_FROM": "",
    "SMTP_HOST": "",
    "MAIL_DIR": "",
    # Web Push on (its default); what is sent is caught in tests/test_morning.py
    "PUSH": "",
    "PUSH_DIR": "",
    "VAPID_SUBJECT": "",
    "VAPID_PRIVATE_KEY_FILE": "",
    "PUSH_ALLOWED_HOSTS": "",
    # A fixed key for the apps' keys (tests/test_sources.py changes it to show a lost key)
    "SECRETS_KEY": TEST_SECRETS_KEY,
    "SECRETS_KEY_FILE": "",
    # OIDC off, passwords on, unless a test sets them (tests/test_oidc_flows.py)
    "OIDC_ISSUER": "",
    "OIDC_CLIENT_ID": "",
    "OIDC_CLIENT_SECRET": "",
    "OIDC_CLIENT_SECRET_FILE": "",
    "OIDC_SCOPES": "",
    "OIDC_LABEL": "",
    "OIDC_AUTO_CREATE": "",
    "PASSWORD_LOGIN": "",
    # Off unless a test signs other apps in (tests/test_provider.py)
    "LOGIN_PROVIDER": "",
    "TERMS_URL": "",
    "REGISTRATION": "",
    "SECURITY_LOG_DAYS": "",
}
HEADERS = {"X-App-CSRF": "1", "Origin": TEST_ORIGIN}


class ApiTestEnvironment:
    def __init__(self, today: date = date(2026, 11, 24)):
        self.today = today
        self._env = mock.patch.dict("os.environ", TEST_ENV)
        self._env.start()
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        configure_sqlite(self.engine)
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, autoflush=False)
        for limiter in (
            login_rate_limiter,
            invitation_rate_limiter,
            register_rate_limiter,
            reset_ip_limiter,
            reset_account_limiter,
            account_mail_limiter,
            oidc_rate_limiter,
            setup_rate_limiter,
            display_rate_limiter,
            provider_rate_limiter,
        ):
            limiter.reset()

        def _db():
            db = self.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = _db
        app.dependency_overrides[get_clock] = lambda: FixedClock(self.today)
        today_service.forget()
        app_state.forget()

    def create_user(
        self, username: str = "alex", password: str = PASSWORD, display_name: str | None = None, role: str = "user"
    ):
        db = self.SessionLocal()
        try:
            return AuthService(AuthRepository(db)).create_user(username, password, display_name, role=role)
        finally:
            db.close()

    def client(self, username: str | None = "alex", password: str = PASSWORD) -> TestClient:
        client = TestClient(app, headers=HEADERS)
        if username:
            response = client.post("/v1/auth/login", json={"username": username, "password": password})
            assert response.status_code == 200, response.text
        return client

    def close(self):
        app.dependency_overrides.clear()
        self.engine.dispose()
        self._env.stop()


def token_of(url: str) -> str:
    """The token of an invitation link (PUBLIC_URL/invite#<token>)."""
    assert "/invite#" in url, url
    return url.split("#", 1)[1]


def accept(client: TestClient, url: str, **fields):
    """Use an invitation link; without a session this creates the account given in fields."""
    return client.post("/v1/invites/accept", json={"token": token_of(url), **fields})


# A provider for tests that only need "OIDC is configured" (no logins through it)
OIDC_ENV = {"OIDC_ISSUER": "https://auth.example.org", "OIDC_CLIENT_ID": "vorzimma", "OIDC_CLIENT_SECRET": "x"}


def link_to_provider(env: "ApiTestEnvironment", username: str) -> None:
    """Link an account to the provider of OIDC_ENV, as a login through it would."""
    db = env.SessionLocal()
    try:
        user = db.query(User).filter_by(username=username).one()
        db.add(OidcIdentity(user_id=user.id, issuer=OIDC_ENV["OIDC_ISSUER"], subject=f"sub-{username}"))
        db.commit()
    finally:
        db.close()


class UsersSetupMixin:
    """Two accounts: alex (instance admin) and sam (joined through alex's invitation)."""

    def setUp(self):
        self.env = ApiTestEnvironment()
        self.env.create_user("alex", display_name="Alex", role="admin")
        self.alex = self.env.client("alex")
        self.alex_id = self.alex.get("/v1/auth/me").json()["id"]
        invitation = self.alex.post("/v1/admin/invitations", json={"role": "user"}).json()
        self.sam = self.env.client(None)
        response = accept(self.sam, invitation["url"], username="sam", display_name="Sam", password=PASSWORD)
        assert response.status_code == 200, response.text
        self.sam_id = self.sam.get("/v1/auth/me").json()["id"]

    def tearDown(self):
        self.env.close()
