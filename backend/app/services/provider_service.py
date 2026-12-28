"""This app as a login provider for others: OpenID Connect, authorization code flow, nothing else.

On purpose the narrow profile (docs/login-provider.md): registered apps only (provider_clients.py),
each with a secret and exactly one address to come back to; codes only, with PKCE; ID tokens signed
with RS256; no refresh tokens, no implicit flow, no request objects, no dynamic registration.

The way of a sign-in:
1. The app sends the browser to `authorize`. Nobody logged in here, or the app asks for a fresh
   login: the browser goes on to the page /signin with the request in the fragment, sealed with
   SECRETS_KEY, and comes back through `resume`. Nothing is stored until somebody is logged in.
2. The browser takes a code back to the app: good for one minute, once, and only for this app, this
   address and this PKCE secret.
3. The app's server swaps it for an ID token and an access token (`exchange`). The access token
   opens nothing but `userinfo`, for ten minutes.

An error goes back to the app only once the app and its address are known to be right; before that
the person sees it here. A code that comes a second time ends the whole sign-in: one of the two who
have it is not the app.
"""

import base64
import hashlib
import hmac
import json
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qsl, unquote_plus, urlencode, urlsplit
from uuid import uuid4

from fastapi import Request, status
from joserfc import jwt
from joserfc.errors import JoseError
from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session

from app.config import get_public_url
from app.errors import AppError
from app.models.provider import ProviderClient, ProviderGrant
from app.models.user import User, UserSession
from app.repositories.auth_repository import AuthRepository
from app.services import secret_box, security_log, signing_keys
from app.services.auth_service import AuthService, utcnow
from app.services.client_address import client_ip
from app.services.login_rate_limiter import LoginRateLimiter

SCOPES = ("openid", "profile", "email")
CODE_TTL = timedelta(seconds=60)
TOKEN_TTL = timedelta(minutes=10)
ID_TOKEN_TTL = timedelta(minutes=10)
# How long somebody may take to log in
REQUEST_TTL = timedelta(hours=1)
MAX_QUERY = 4000
CHALLENGE = re.compile(r"^[A-Za-z0-9_-]{43}$")
VERIFIER = re.compile(r"^[A-Za-z0-9._~-]{43,128}$")
# Every one of these means the same here: log in again. There is no page to agree on, the admin has
# agreed by adding the app
FRESH_PROMPTS = {"login", "consent", "select_account"}
FORM = "application/x-www-form-urlencoded"
SIGNIN_PAGE = "/signin"

# Wrong secrets, per app and address; the apps' servers may all come from one address
provider_rate_limiter = LoginRateLimiter("provider", account_limit=20, ip_limit=200)


class SigninError(Exception):
    """Shown to the person on /signin: the app or its address is not known, so nothing goes back to it."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class ReturnError(Exception):
    """Goes back to the app with the browser (OpenID Connect Core 3.1.2.6)."""

    def __init__(self, error: str, description: str):
        super().__init__(error)
        self.error = error
        self.description = description


class OAuthError(Exception):
    """An answer to the app's server (RFC 6749, 5.2; RFC 6750, 3.1)."""

    def __init__(self, error: str, description: str, status_code: int = 400, headers: dict | None = None):
        super().__init__(error)
        self.error = error
        self.description = description
        self.status_code = status_code
        self.headers = headers or {}


def issuer() -> str:
    return get_public_url()


def _endpoint(name: str) -> str:
    return f"{issuer()}/api/v1/oauth/{name}"


def discovery() -> dict:
    return {
        "issuer": issuer(),
        "authorization_endpoint": _endpoint("authorize"),
        "token_endpoint": _endpoint("token"),
        "userinfo_endpoint": _endpoint("userinfo"),
        "jwks_uri": _endpoint("jwks"),
        "scopes_supported": list(SCOPES),
        "response_types_supported": ["code"],
        "response_modes_supported": ["query"],
        "grant_types_supported": ["authorization_code"],
        "subject_types_supported": ["public"],
        "id_token_signing_alg_values_supported": [signing_keys.ALGORITHM],
        "token_endpoint_auth_methods_supported": ["client_secret_basic", "client_secret_post"],
        "code_challenge_methods_supported": ["S256"],
        "claims_supported": [
            "iss",
            "sub",
            "aud",
            "exp",
            "iat",
            "auth_time",
            "nonce",
            "at_hash",
            "name",
            "preferred_username",
            "locale",
            "email",
            "email_verified",
        ],
        "claims_parameter_supported": False,
        "request_parameter_supported": False,
        "request_uri_parameter_supported": False,
        "authorization_response_iss_parameter_supported": True,
    }


def _hash(value: str) -> str:
    return AuthService.hash_token(value)


def _s256(value: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(value.encode("ascii")).digest()).rstrip(b"=").decode()


def _pairs(text: str) -> list[tuple[str, str]]:
    # strict_parsing would refuse an empty query; the separator is & only
    return parse_qsl(text, keep_blank_values=True, errors="strict", max_num_fields=60)


# --- Asking for a sign-in -------------------------------------------------------------------------


@dataclass(frozen=True)
class Wish:
    """What the app asks for, checked."""

    scope: str
    nonce: str | None
    challenge: str | None
    fresh: bool
    silent: bool
    max_age: int | None
    # The account the app thinks is here (id_token_hint)
    subject: str | None


@dataclass(frozen=True)
class SigninRequest:
    """For the page /signin."""

    app: str
    # Already logged in, and recently enough: the page goes on without asking
    ready: bool
    login_hint: str | None


class ProviderService:
    def __init__(self, db: Session):
        self.db = db

    # --- The browser: authorize, and back from the login page ---------------

    def authorize(self, request: Request, query: str) -> str:
        """Where the browser goes from here: back to the app, or to the login page."""
        if len(query) > MAX_QUERY:
            raise SigninError("signin_request_invalid")
        try:
            pairs = _pairs(query)
        except ValueError as exc:
            raise SigninError("signin_request_invalid") from exc
        names = [name for name, _ in pairs]
        return self._go(request, dict(pairs), {name for name in names if names.count(name) > 1}, asked_at=None)

    def resume(self, request: Request, sealed: str) -> str:
        """The same request again, after the login."""
        params, asked_at = self._unseal(sealed)
        return self._go(request, params, set(), asked_at=asked_at)

    def describe(self, request: Request, sealed: str) -> SigninRequest:
        params, asked_at = self._unseal(sealed)
        client = self._client(params, set())
        try:
            wish = self._wish(client, params, set())
        except ReturnError as exc:
            raise SigninError("signin_request_invalid") from exc
        session = self._session(request)
        hint = params.get("login_hint", "").strip()
        return SigninRequest(
            app=client.name,
            ready=session is not None and not self._needs_login(session, wish, asked_at),
            login_hint=hint if 0 < len(hint) <= 80 else None,
        )

    def _go(self, request: Request, params: dict[str, str], twice: set[str], asked_at: datetime | None) -> str:
        client = self._client(params, twice)
        try:
            wish = self._wish(client, params, twice)
            session = self._session(request)
            if session is None or self._needs_login(session, wish, asked_at):
                if wish.silent:
                    raise ReturnError("login_required", "Nobody is logged in, or not recently enough")
                # Back from the login page and still not fresh: the page asks (again)
                return self._login_page(params, asked_at or utcnow())
            if wish.subject is not None and session.user.subject != wish.subject:
                # Somebody else than the app expects. After a login it stays that way
                if wish.silent or asked_at is not None:
                    raise ReturnError("login_required", "Another account is logged in")
                return self._login_page(params, utcnow())
            answer = {"code": self._grant(client, session, wish)}
        except ReturnError as exc:
            self.db.rollback()
            answer = {"error": exc.error, "error_description": exc.description}
        if params.get("state"):
            answer["state"] = params["state"]
        # Which provider this answer comes from (RFC 9207)
        answer["iss"] = issuer()
        separator = "&" if urlsplit(client.redirect_uri).query else "?"
        return client.redirect_uri + separator + urlencode(answer)

    def _client(self, params: dict[str, str], twice: set[str]) -> ProviderClient:
        """The app and its address, before anything goes back there."""
        client = None
        if params.get("client_id") and "client_id" not in twice:
            client = self.db.scalars(
                select(ProviderClient).where(ProviderClient.client_id == params["client_id"])
            ).first()
        if client is None:
            raise SigninError("signin_unknown_app")
        if "redirect_uri" in twice or params.get("redirect_uri") != client.redirect_uri:
            raise SigninError("signin_wrong_address")
        return client

    def _wish(self, client: ProviderClient, params: dict[str, str], twice: set[str]) -> Wish:
        if twice:
            raise ReturnError("invalid_request", "A parameter was sent twice")
        for name in ("request", "request_uri", "registration"):
            if name in params:
                raise ReturnError(f"{name}_not_supported", f"The parameter {name} is not supported")
        if not params.get("response_type"):
            raise ReturnError("invalid_request", "response_type is missing")
        if params["response_type"] != "code":
            raise ReturnError("unsupported_response_type", "Only response_type=code is supported")
        if params.get("response_mode", "query") != "query":
            raise ReturnError("invalid_request", "Only response_mode=query is supported")
        asked = params.get("scope", "").split()
        if "openid" not in asked:
            raise ReturnError("invalid_scope", "The scope openid is missing")
        challenge = params.get("code_challenge")
        if challenge is None and ("code_challenge_method" in params or client.requires_pkce):
            raise ReturnError("invalid_request", "code_challenge is missing (PKCE)")
        if challenge is not None:
            # Without a method RFC 7636 means "plain", which is no protection
            if params.get("code_challenge_method") != "S256":
                raise ReturnError("invalid_request", "Only code_challenge_method=S256 is supported")
            if not CHALLENGE.match(challenge):
                raise ReturnError("invalid_request", "code_challenge is not a SHA-256 in base64url")
        nonce = params.get("nonce") or None
        if nonce is not None and len(nonce) > 500:
            raise ReturnError("invalid_request", "The nonce is too long")
        prompts = set(params.get("prompt", "").split())
        if prompts - FRESH_PROMPTS - {"none"} or ("none" in prompts and len(prompts) > 1):
            raise ReturnError("invalid_request", "This prompt is not supported")
        max_age = params.get("max_age")
        if max_age is not None and not re.fullmatch(r"[0-9]{1,9}", max_age):
            raise ReturnError("invalid_request", "max_age must be a number of seconds")
        hint = params.get("id_token_hint")
        return Wish(
            scope=" ".join(scope for scope in SCOPES if scope in asked),
            nonce=nonce,
            challenge=challenge,
            fresh=bool(prompts & FRESH_PROMPTS),
            silent="none" in prompts,
            max_age=int(max_age) if max_age is not None else None,
            subject=self._hinted(hint) if hint else None,
        )

    def _hinted(self, token: str) -> str:
        """Who an ID token from here was about; it may have expired long ago."""
        try:
            claims = jwt.decode(token, signing_keys.current(self.db), algorithms=[signing_keys.ALGORITHM]).claims
        except (JoseError, ValueError) as exc:
            raise ReturnError("invalid_request", "id_token_hint is not an ID token from here") from exc
        if claims.get("iss") != issuer() or not isinstance(claims.get("sub"), str):
            raise ReturnError("invalid_request", "id_token_hint is not an ID token from here")
        return claims["sub"]

    def _session(self, request: Request) -> UserSession | None:
        try:
            return AuthService(AuthRepository(self.db)).current_session(request)
        except AppError:
            return None

    @staticmethod
    def _needs_login(session: UserSession, wish: Wish, asked_at: datetime | None) -> bool:
        logged_in = session.authenticated_at or session.created_at
        # Through a provider that did not have to ask, nobody knows when the person last proved
        # who they are: enough for going on, not for an app that wants to be sure
        if session.proven and asked_at is not None and logged_in >= asked_at:
            return False
        if wish.fresh:
            return True
        if wish.max_age is None:
            return False
        return not session.proven or logged_in < utcnow() - timedelta(seconds=wish.max_age)

    @staticmethod
    def _login_page(params: dict[str, str], asked_at: datetime) -> str:
        text = json.dumps({"for": "signin", "asked_at": asked_at.isoformat(), "params": params})
        return f"{get_public_url()}{SIGNIN_PAGE}#request={secret_box.seal(text)}"

    @staticmethod
    def _unseal(sealed: str) -> tuple[dict[str, str], datetime]:
        text = secret_box.unseal(sealed)
        try:
            content = json.loads(text) if text is not None else None
        except ValueError:
            content = None
        # Other sealed texts (an app's key) are no request
        if not isinstance(content, dict) or content.get("for") != "signin":
            raise SigninError("signin_request_invalid")
        asked_at = datetime.fromisoformat(content["asked_at"])
        if asked_at < utcnow() - REQUEST_TTL:
            raise SigninError("signin_expired")
        return content["params"], asked_at

    def _grant(self, client: ProviderClient, session: UserSession, wish: Wish) -> str:
        now = utcnow()
        self.db.execute(
            delete(ProviderGrant).where(
                ProviderGrant.code_expires_at <= now,
                or_(ProviderGrant.token_expires_at.is_(None), ProviderGrant.token_expires_at <= now),
            )
        )
        code = secrets.token_urlsafe(32)
        self._name(session.user)
        self.db.add(
            ProviderGrant(
                client_id=client.id,
                user_id=session.user_id,
                session_id=session.id,
                code_hash=_hash(code),
                code_expires_at=now + CODE_TTL,
                redirect_uri=client.redirect_uri,
                code_challenge=wish.challenge,
                nonce=wish.nonce,
                scope=wish.scope,
                auth_time=session.authenticated_at or session.created_at,
                created_at=now,
            )
        )
        self.db.commit()
        return code

    def _name(self, user: User) -> None:
        """The account's name for the apps, made once."""
        if user.subject is None:
            # Two sign-ins at the same moment: the first one counts for both
            self.db.execute(update(User).where(User.id == user.id, User.subject.is_(None)).values(subject=str(uuid4())))
            self.db.refresh(user, ["subject"])

    # --- The app's server ---------------------------------------------------

    def exchange(self, request: Request, body: bytes) -> dict:
        """A code for an ID token and an access token."""
        form = _form(request, body)
        client = self._authenticated(request, form)
        if not form.get("grant_type"):
            raise OAuthError("invalid_request", "grant_type is missing")
        if form["grant_type"] != "authorization_code":
            raise OAuthError("unsupported_grant_type", "Only grant_type=authorization_code is supported")
        if not form.get("code") or not form.get("redirect_uri"):
            raise OAuthError("invalid_request", "code and redirect_uri are required")
        grant = self._take(form["code"])
        problem = _problem(grant, client, form)
        if problem is not None:
            self.db.delete(grant)
            self.db.commit()
            raise OAuthError("invalid_grant", problem)
        now = utcnow()
        token = secrets.token_urlsafe(32)
        grant.token_hash = _hash(token)
        grant.token_expires_at = now + TOKEN_TTL
        client.last_used_at = now
        id_token = self._id_token(grant, client, token)
        security_log.record(self.db, "provider.signed_in", target=grant.user, commit=False, app=client.name)
        scope = grant.scope
        self.db.commit()
        return {
            "access_token": token,
            "token_type": "Bearer",
            "expires_in": int(TOKEN_TTL.total_seconds()),
            "scope": scope,
            "id_token": id_token,
        }

    def _authenticated(self, request: Request, form: dict[str, str]) -> ProviderClient:
        """The app by its secret, in the header or in the form, never in both."""
        header = request.headers.get("Authorization")
        if header is not None:
            if "client_secret" in form:
                raise OAuthError("invalid_request", "The secret was sent twice")
            client_id, secret = _basic(header)
            if form.get("client_id", client_id) != client_id:
                raise OAuthError("invalid_request", "Two different client_id were sent")
        else:
            client_id, secret = form.get("client_id", ""), form.get("client_secret", "")
        client = self.db.scalars(select(ProviderClient).where(ProviderClient.client_id == client_id)).first()
        address = client_ip(request)
        # An unknown name counts as one: it must not fill the memory with names somebody makes up
        key = f"{client.client_id if client is not None else '?'}|{address}"
        try:
            provider_rate_limiter.check(key, address)
        except AppError as exc:
            raise OAuthError(
                "temporarily_unavailable", "Too many failed attempts", exc.status_code, dict(exc.headers or {})
            ) from exc
        if client is None or not hmac.compare_digest(_hash(secret), client.secret_hash):
            security_log.count_failure(self.db, provider_rate_limiter, key, request)
            raise OAuthError(
                "invalid_client",
                "Unknown app or wrong secret",
                status.HTTP_401_UNAUTHORIZED,
                {"WWW-Authenticate": 'Basic realm="oauth"'},
            )
        return client

    def _take(self, code: str) -> ProviderGrant:
        """The sign-in behind a code, for the first who comes with it."""
        code_hash = _hash(code)
        taken = self.db.execute(
            update(ProviderGrant)
            .where(ProviderGrant.code_hash == code_hash, ProviderGrant.used_at.is_(None))
            .values(used_at=utcnow())
        ).rowcount
        self.db.commit()
        if taken != 1:
            # Used before: the token somebody got for it ends as well (RFC 6749, 4.1.2)
            self.db.execute(delete(ProviderGrant).where(ProviderGrant.code_hash == code_hash))
            self.db.commit()
            raise OAuthError("invalid_grant", "The code is wrong, expired or already used")
        grant = self.db.scalars(select(ProviderGrant).where(ProviderGrant.code_hash == code_hash)).first()
        if grant is None:
            # Logged out in this very moment
            raise OAuthError("invalid_grant", "The code is wrong, expired or already used")
        return grant

    def _id_token(self, grant: ProviderGrant, client: ProviderClient, access_token: str) -> str:
        now = datetime.now(UTC)
        digest = hashlib.sha256(access_token.encode("ascii")).digest()
        claims = {
            "iss": issuer(),
            "sub": grant.user.subject,
            "aud": client.client_id,
            "iat": int(now.timestamp()),
            "exp": int((now + ID_TOKEN_TTL).timestamp()),
            "auth_time": int(grant.auth_time.replace(tzinfo=UTC).timestamp()),
            "at_hash": base64.urlsafe_b64encode(digest[: len(digest) // 2]).rstrip(b"=").decode(),
        }
        if grant.nonce is not None:
            claims["nonce"] = grant.nonce
        key = signing_keys.current(self.db)
        return jwt.encode({"alg": signing_keys.ALGORITHM, "kid": key.kid}, claims, key, [signing_keys.ALGORITHM])

    def userinfo(self, request: Request, body: bytes | None) -> dict:
        """About the person, as far as the app has asked for it."""
        token = _bearer(request, body)
        grant = self.db.scalars(select(ProviderGrant).where(ProviderGrant.token_hash == _hash(token))).first()
        if grant is None or grant.token_expires_at <= utcnow() or not grant.user.is_active:
            raise _token_refused()
        user, scopes = grant.user, grant.scope.split()
        claims: dict = {"sub": user.subject}
        if "profile" in scopes:
            claims |= {"name": user.display_name, "preferred_username": user.username}
            if user.locale:
                claims["locale"] = user.locale
        if "email" in scopes and user.email:
            # Only confirmed addresses are stored at all
            claims |= {"email": user.email, "email_verified": True}
        return claims


def _problem(grant: ProviderGrant, client: ProviderClient, form: dict[str, str]) -> str | None:
    """Why this code is not good for this app; it is used up either way."""
    if grant.client_id != client.id or grant.code_expires_at <= utcnow() or not grant.user.is_active:
        return "The code is wrong, expired or already used"
    if form["redirect_uri"] != grant.redirect_uri:
        return "The redirect_uri is not the one the code was made for"
    verifier = form.get("code_verifier")
    if grant.code_challenge is None:
        # Somebody has taken the challenge out of the request on its way
        return "The code was made without PKCE" if verifier is not None else None
    if verifier is None or not VERIFIER.match(verifier):
        return "code_verifier is missing or malformed"
    if not hmac.compare_digest(_s256(verifier), grant.code_challenge):
        return "The code_verifier does not match"
    return None


def _form(request: Request, body: bytes) -> dict[str, str]:
    if request.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != FORM:
        raise OAuthError("invalid_request", f"Send the parameters as {FORM}")
    try:
        pairs = _pairs(body.decode("ascii"))
    except ValueError as exc:
        raise OAuthError("invalid_request", "The parameters cannot be read") from exc
    form = dict(pairs)
    if len(form) != len(pairs):
        raise OAuthError("invalid_request", "A parameter was sent twice")
    return form


def _basic(header: str) -> tuple[str, str]:
    """client_secret_basic: both halves are url-encoded (RFC 6749, 2.3.1)."""
    scheme, _, value = header.partition(" ")
    try:
        if scheme.lower() != "basic":
            raise ValueError
        client_id, separator, secret = base64.b64decode(value.strip(), validate=True).decode("utf-8").partition(":")
        if not separator:
            raise ValueError
    except ValueError:
        # Refused like a wrong secret
        return "", ""
    return unquote_plus(client_id), unquote_plus(secret)


def _token_refused() -> OAuthError:
    return OAuthError(
        "invalid_token",
        "The access token is wrong or has expired",
        status.HTTP_401_UNAUTHORIZED,
        {"WWW-Authenticate": 'Bearer error="invalid_token"'},
    )


def _bearer(request: Request, body: bytes | None) -> str:
    scheme, _, header = request.headers.get("Authorization", "").partition(" ")
    token = header.strip() if scheme.lower() == "bearer" else ""
    if body:
        in_form = _form(request, body).get("access_token", "")
        if token and in_form:
            raise OAuthError("invalid_request", "The access token was sent twice")
        token = token or in_form
    if not token:
        raise OAuthError(
            "invalid_token", "No access token", status.HTTP_401_UNAUTHORIZED, {"WWW-Authenticate": "Bearer"}
        )
    return token
