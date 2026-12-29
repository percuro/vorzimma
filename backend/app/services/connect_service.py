"""Connecting an app: the person confirms it in the app, and the overview gets a key of its own.

The way there and back, as with a login provider (authorization code with PKCE, S256 only):

1. `start` keeps a one-time state and the secret behind it, and names the app's page `/connect`. What
   is asked for stands in the fragment, which browsers do not send to any server.
2. The person is logged in to the app, sees what the overview may do from now on, and confirms. The
   app sends them back to `/connected` with a code, again in the fragment.
3. `finish` checks that the state was given to this very person, takes it away, and exchanges code
   and secret for the key: from server to server, at the address an admin entered. So the key is
   never in the browser, and nobody can be made to connect somebody else's account.

The key belongs to one person, may only do what it was asked for, and is stored encrypted. Taking a
connection away also withdraws the key in the app; the app shows it as well and can withdraw it there.
"""

import base64
import hashlib
import json
import logging
import secrets
from datetime import timedelta
from urllib.parse import urlencode

import httpx
from fastapi import status
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import __version__
from app.config import APP_NAME
from app.errors import AppError
from app.models.source import Source, SourceConnection, SourceKey
from app.models.user import User
from app.services import app_state, secret_box, security_log, source_invites, today_service
from app.services.auth_service import utcnow
from app.services.source_kinds import KINDS, SCOPE_INVITE, passes_login

logger = logging.getLogger(__name__)

# Long enough to log in to the app first
VALID_FOR = timedelta(minutes=15)
TIMEOUT_SECONDS = 5.0
MAX_RESPONSE_BYTES = 16 * 1024


class _Connected(BaseModel):
    """What an app answers to the code; anything else in it is ignored."""

    token: str = Field(min_length=8, max_length=200, pattern=r"^[\x21-\x7e]+$")
    scopes: list[str] = Field(min_length=1, max_length=10)
    group_id: int | None = Field(default=None, ge=1)
    group_name: str | None = None
    account: str | None = None


def _hash(state: str) -> str:
    return hashlib.sha256(state.encode("utf-8")).hexdigest()


def _challenge(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")


def connectable(db: Session, source_id: int) -> Source:
    source = db.get(Source, source_id)
    if source is None or not source.enabled:
        raise AppError(status.HTTP_404_NOT_FOUND, "source_not_found", "App not found")
    if not KINDS[source.kind].connect:
        raise AppError(status.HTTP_409_CONFLICT, "no_connection", "This app cannot be connected", app=source.name)
    return source


async def start(
    db: Session,
    user: User,
    source_id: int,
    transport: httpx.AsyncBaseTransport | None = None,
    *,
    invite: bool = False,
    own_access: bool = False,
) -> str:
    """The address in the app where the person confirms. `invite`: an admin also wants to bring others
    into the app. `own_access`: do not make an account there, although somebody invited them."""
    source = connectable(db, source_id)
    kind = KINDS[source.kind]
    key = db.scalars(select(SourceKey).where(SourceKey.user_id == user.id, SourceKey.source_id == source.id)).first()
    # Connecting again keeps the permission
    invite = kind.invite_from is not None and user.role == "admin" and (invite or source_invites.may_invite(key))
    needed = kind.invite_from if invite else kind.connect_from
    # An app that is away or has no such page yet: say so before leaving
    reachable, version = await app_state.version_of(source, transport)
    if not reachable:
        raise _unclear(source.name)
    if needed is not None and app_state.older(version, needed):
        raise AppError(
            status.HTTP_409_CONFLICT,
            "app_too_old_to_connect",
            "The app must be updated first",
            app=source.name,
            version=version,
            needs_version=needed,
        )
    link = None
    if not own_access:
        async with _client(transport) as client:
            link = await source_invites.link_for(db, user, source, client)
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    now = utcnow()
    # One at a time per person and app; what others left behind goes with it
    db.execute(
        delete(SourceConnection).where(
            (SourceConnection.expires_at <= now)
            | ((SourceConnection.user_id == user.id) & (SourceConnection.source_id == source.id))
        )
    )
    db.add(
        SourceConnection(
            state_hash=_hash(state),
            user_id=user.id,
            source_id=source.id,
            verifier=secret_box.seal(verifier),
            expires_at=now + VALID_FOR,
        )
    )
    db.commit()
    scopes = (*kind.connect, SCOPE_INVITE) if invite else kind.connect
    asked = {"state": state, "code_challenge": _challenge(verifier), "scopes": ",".join(scopes)}
    if link is not None:
        # The app suggests these for the new account
        asked |= {"invite": link, "name": user.display_name, "username": user.username}
    way = "?via=provider" if passes_login(source, user) else ""
    return f"{source.public_url}/connect{way}#{urlencode(asked, safe=',')}"


def _take(db: Session, user: User, state: str) -> tuple[Source, str]:
    """The app and the secret of a state this person was given; it is gone afterwards, whatever comes next."""
    found = db.execute(
        delete(SourceConnection)
        .where(SourceConnection.state_hash == _hash(state), SourceConnection.user_id == user.id)
        .returning(SourceConnection.source_id, SourceConnection.verifier, SourceConnection.expires_at)
    ).first()
    db.commit()
    verifier = secret_box.unseal(found.verifier) if found is not None and found.expires_at > utcnow() else None
    if found is None or verifier is None:
        raise _expired()
    return connectable(db, found.source_id), verifier


def drop(db: Session, user: User, state: str) -> None:
    """Not confirmed in the app: what was begun ends here."""
    db.execute(
        delete(SourceConnection).where(SourceConnection.state_hash == _hash(state), SourceConnection.user_id == user.id)
    )
    db.commit()


async def finish(
    db: Session, user: User, state: str, code: str, transport: httpx.AsyncBaseTransport | None = None
) -> int:
    """Exchange the code for the key and keep it. Returns the app's number here."""
    source, verifier = _take(db, user, state)
    source_id, name = source.id, source.name
    connected = await _exchange(source, code, verifier, transport)
    kind = KINDS[source.kind]
    # Nothing beyond what was asked for is relied on
    scopes = [scope for scope in kind.connect if scope in connected.scopes]
    if scopes and user.role == "admin" and SCOPE_INVITE in connected.scopes:
        scopes.append(SCOPE_INVITE)
    if not scopes or (kind.needs_group and connected.group_id is None):
        # A key nobody would use: not left behind in the app
        await revoke([(_token_url(source), connected.token)], transport)
        raise _unclear(name)
    row = db.scalars(select(SourceKey).where(SourceKey.user_id == user.id, SourceKey.source_id == source_id)).first()
    before = revocable(source, row) if row is not None else None
    if row is None:
        row = SourceKey(user_id=user.id, source_id=source_id, secret="", hint="")
        db.add(row)
    row.secret = secret_box.seal(connected.token)
    row.hint = secret_box.hint(connected.token)
    row.scopes = " ".join(scopes)
    row.group_id = connected.group_id if kind.needs_group else None
    row.group_name = (connected.group_name or "")[:100] or None if kind.needs_group else None
    row.account_name = (connected.account or "")[:100] or None
    row.updated_at = utcnow()
    source_invites.end(db, user.id, source_id)
    security_log.record(db, "account.app_connected", actor=user, target=user, commit=False, app=name)
    db.commit()
    today_service.forget(source_id=source_id, user_id=user.id)
    if before is not None:
        await revoke([before], transport)
    return source_id


def _expired() -> AppError:
    return AppError(status.HTTP_409_CONFLICT, "connection_expired", "Please start again")


def _unclear(name: str) -> AppError:
    return AppError(status.HTTP_502_BAD_GATEWAY, "app_no_answer", "The app did not answer as expected", app=name)


def _token_url(source: Source) -> str:
    return f"{source.internal_url or source.public_url}/api/v1/connect/token"


async def _exchange(source: Source, code: str, verifier: str, transport: httpx.AsyncBaseTransport | None) -> _Connected:
    try:
        async with _client(transport) as client:
            async with client.stream(
                "POST", _token_url(source), json={"code": code, "code_verifier": verifier}
            ) as response:
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_RESPONSE_BYTES:
                        raise _unclear(source.name)
    except httpx.HTTPError as exc:
        logger.info("%s: not connected, %s", source.name, type(exc).__name__)
        raise _unclear(source.name) from exc
    if response.status_code in (400, 422):
        # Too late, or used already
        raise _expired()
    if response.status_code != 201:
        logger.info("%s: not connected, HTTP %s", source.name, response.status_code)
        raise _unclear(source.name)
    try:
        return _Connected.model_validate(json.loads(body))
    except (ValueError, ValidationError) as exc:
        logger.info("%s: not connected, the answer is not understood", source.name)
        raise _unclear(source.name) from exc


def _client(transport: httpx.AsyncBaseTransport | None) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        timeout=httpx.Timeout(TIMEOUT_SECONDS),
        # A key and a code go to the address that was entered, nowhere else
        follow_redirects=False,
        transport=transport,
        headers={"Accept": "application/json", "User-Agent": f"{APP_NAME}/{__version__}"},
    )


# --- Taking it back -----------------------------------------------------------------------------


# The address that withdraws a key, and the key
type Revocable = tuple[str, str]


def revocable(source: Source, row: SourceKey) -> Revocable | None:
    """A connected key can be withdrawn in the app; one entered by hand belongs to whoever made it."""
    if not row.connected:
        return None
    key = secret_box.unseal(row.secret)
    return (_token_url(source), key) if key else None


def all_revocable(db: Session, *, user_id: int | None = None, source_id: int | None = None) -> list[Revocable]:
    """The connected keys of a person or of an app, to collect before the rows are gone."""
    query = select(SourceKey).where(SourceKey.scopes.is_not(None))
    if user_id is not None:
        query = query.where(SourceKey.user_id == user_id)
    if source_id is not None:
        query = query.where(SourceKey.source_id == source_id)
    return [found for row in db.scalars(query) if (found := revocable(row.source, row)) is not None]


async def revoke(keys: list[Revocable], transport: httpx.AsyncBaseTransport | None = None) -> bool:
    """Withdraw keys in their apps. False: at least one app did not say yes; it still lists the key,
    where it can be withdrawn by hand."""
    done = True
    if not keys:
        return done
    async with _client(transport) as client:
        for url, key in keys:
            try:
                response = await client.request("DELETE", url, headers={"Authorization": f"Bearer {key}"})
                # 401: withdrawn there before
                done = done and response.status_code in (204, 401)
            except httpx.HTTPError as exc:
                logger.info("A key was not withdrawn, %s", type(exc).__name__)
                done = False
    return done
