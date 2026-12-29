"""One invitation for the overview and the apps of the household.

An admin who invites somebody here also chooses the apps they should have (`allow`). The apps keep
their own accounts, so each of them has to let the person in. That happens when the person connects
the app (connect_service.start): only then the server asks the app for a one-time link, with the key
of the admin who invited, and sends the person there with it. The app shows one page that makes the
account, joins the household and connects.

What limits it:

- The admin's key may do that only if the admin agreed to it in the app (the scope `invite`), and only
  as long as they are an admin there. The app checks both each time; a key entered by hand cannot.
- The admin has to be one here as well, still, when the person comes.
- It is for this person and this app, for GRANT_FOR, and a few times (MAX_ATTEMPTS), because a link
  that was opened and left again is spent. It ends once the app is connected.
- The link itself is made just before it is needed and goes to the person's browser in the fragment.
  The key never leaves the server.
- Nobody holds two links for one invitation: the one given out last is kept here, encrypted, and sent
  along when the app is asked again (`instead_of`). The app then ends it, or says that somebody
  already came in with it; in that case there is no other one, and they log in there.
"""

import json
import logging
from collections.abc import Iterable
from datetime import timedelta

import httpx
from fastapi import status
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models.source import Source, SourceInvite, SourceKey
from app.models.user import User
from app.schemas.sources import InvitableApp, PersonApp
from app.services import secret_box, security_log
from app.services.auth_service import utcnow
from app.services.source_access import ordered
from app.services.source_kinds import KINDS, SCOPE_INVITE

logger = logging.getLogger(__name__)

GRANT_FOR = timedelta(days=30)
MAX_ATTEMPTS = 5


class _Link(BaseModel):
    """What an app answers; anything else in it is ignored."""

    token: str = Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")


def may_invite(key: SourceKey | None) -> bool:
    return key is not None and SCOPE_INVITE in (key.scope_list or [])


def _keys(db: Session, user: User) -> dict[int, SourceKey]:
    return {key.source_id: key for key in db.scalars(select(SourceKey).where(SourceKey.user_id == user.id))}


def _apps(db: Session) -> list[Source]:
    return [source for source in ordered(db, enabled_only=True) if KINDS[source.kind].invite_from is not None]


def invitable(db: Session, admin: User) -> list[InvitableApp]:
    """The apps an invitation can bring along, and whether this admin allowed that there."""
    keys = _keys(db, admin)
    return [
        InvitableApp(
            source_id=source.id,
            kind=source.kind,
            name=source.name,
            allowed=may_invite(keys.get(source.id)),
            group_name=key.group_name if (key := keys.get(source.id)) is not None else None,
        )
        for source in _apps(db)
    ]


def check(db: Session, admin: User, source_ids: Iterable[int]) -> list[Source]:
    """The chosen apps; an error if this admin cannot bring somebody into one of them."""
    wanted = set(source_ids)
    found = [source for source in _apps(db) if source.id in wanted]
    if len(found) != len(wanted):
        raise AppError(status.HTTP_404_NOT_FOUND, "source_not_found", "App not found")
    keys = _keys(db, admin)
    for source in found:
        if not may_invite(keys.get(source.id)):
            raise AppError(
                status.HTTP_409_CONFLICT, "app_invite_not_allowed", "Allow it in the app first", app=source.name
            )
    return found


def stored(sources: list[Source]) -> str | None:
    return " ".join(str(source.id) for source in sources) or None


def names(db: Session, source_ids: str | None) -> list[str]:
    """The apps that come with an invitation, by name; one that is gone or switched off is left out."""
    if not source_ids:
        return []
    wanted = {int(source_id) for source_id in source_ids.split()}
    return [source.name for source in _apps(db) if source.id in wanted]


def allow(db: Session, inviter_id: int | None, person: User, source_ids: str | None) -> None:
    """The invitation was used: what came with it now belongs to the new account. Not committed here."""
    if inviter_id is None or not source_ids:
        return
    wanted = {int(source_id) for source_id in source_ids.split()}
    for source_id in db.scalars(select(Source.id).where(Source.id.in_(wanted))):
        db.add(SourceInvite(user_id=person.id, source_id=source_id, inviter_id=inviter_id))


def _open(db: Session, person: User) -> list[SourceInvite]:
    return list(
        db.scalars(
            select(SourceInvite).where(
                SourceInvite.user_id == person.id, SourceInvite.created_at > utcnow() - GRANT_FOR
            )
        )
    )


def inviters(db: Session, person: User) -> dict[int, str]:
    """The apps this person is invited to and has not connected yet, and who invited them."""
    return {invite.source_id: invite.inviter.display_name for invite in _open(db, person)}


def apps_of(db: Session, person: User) -> list[PersonApp]:
    """For the administration: which apps somebody has connected or is invited to."""
    connected = {source_id for source_id, key in _keys(db, person).items() if key.connected}
    invited = {invite.source_id for invite in _open(db, person)} - connected
    return [
        PersonApp(source_id=source.id, state="connected" if source.id in connected else "invited")
        for source in _apps(db)
        if source.id in connected | invited
    ]


def export_rows(db: Session, person: User) -> list[dict]:
    """For "my data": the apps this person was invited to and has not connected, past ones included."""
    return [
        {
            "app": source.name,
            "invited_by": invite.inviter.display_name,
            "created_at": invite.created_at.isoformat(),
            "attempts": invite.attempts,
        }
        for invite, source in db.execute(
            select(SourceInvite, Source)
            .join(Source, Source.id == SourceInvite.source_id)
            .where(SourceInvite.user_id == person.id)
            .order_by(SourceInvite.id)
        )
    ]


def set_for(db: Session, admin: User, person: User, source_ids: list[int]) -> list[PersonApp]:
    """Invite somebody who has an account here already; what is left out is taken back."""
    connected = {app.source_id for app in apps_of(db, person) if app.state == "connected"}
    before = {invite.source_id: invite for invite in _open(db, person)}
    wanted = set(source_ids) - connected
    # Inviting again starts over: new attempts, a new month, with the key of whoever does it now
    chosen = check(db, admin, wanted)
    db.execute(delete(SourceInvite).where(SourceInvite.user_id == person.id))
    for source in chosen:
        db.add(SourceInvite(user_id=person.id, source_id=source.id, inviter_id=admin.id))
    if set(before) != wanted:
        security_log.record(
            db,
            "admin.apps_offered",
            actor=admin,
            target=person,
            commit=False,
            apps=[source.name for source in chosen],
        )
    db.commit()
    return apps_of(db, person)


def end(db: Session, user_id: int, source_id: int) -> None:
    """The app is connected. Not committed here."""
    db.execute(delete(SourceInvite).where(SourceInvite.user_id == user_id, SourceInvite.source_id == source_id))


async def link_for(db: Session, person: User, source: Source, client: httpx.AsyncClient) -> str | None:
    """A one-time link into the app for this person. None: nobody invited them, they need their own access."""
    invite = next((invite for invite in _open(db, person) if invite.source_id == source.id), None)
    if invite is None:
        return None
    inviter = invite.inviter
    key = db.scalars(select(SourceKey).where(SourceKey.user_id == inviter.id, SourceKey.source_id == source.id)).first()
    secret = secret_box.unseal(key.secret) if key is not None and may_invite(key) else None
    if secret is None or not inviter.is_active or inviter.role != "admin" or invite.attempts >= MAX_ATTEMPTS:
        raise _spent(source, inviter)
    invite_id, earlier = invite.id, secret_box.unseal(invite.link) if invite.link else None
    attempt = _claim(db, invite_id, invite.attempts)
    if attempt is None:
        raise _spent(source, inviter)
    url = f"{source.internal_url or source.public_url}/api/v1/connect/invitations"
    body = {"json": {"instead_of": earlier}} if earlier else {}
    try:
        response = await client.post(url, headers={"Authorization": f"Bearer {secret}"}, **body)
        if response.status_code == status.HTTP_201_CREATED:
            link = _Link.model_validate(json.loads(response.content)).token
            if _keep(db, invite_id, attempt, link):
                return link
            # Asked twice at the same time: only the later one gets a link
            raise _spent(source, inviter)
    except (httpx.HTTPError, ValueError, ValidationError) as exc:
        logger.info("%s: no invitation, %s", source.name, type(exc).__name__)
        raise AppError(
            status.HTTP_502_BAD_GATEWAY, "app_no_answer", "The app did not answer as expected", app=source.name
        ) from exc
    if response.status_code == status.HTTP_409_CONFLICT and earlier:
        # They made their account there already and only have to log in
        return None
    # Not an admin there any more, the key withdrawn, or too many in a day
    logger.info("%s: no invitation, HTTP %s", source.name, response.status_code)
    raise _spent(source, inviter)


def _claim(db: Session, invite_id: int, seen: int) -> int | None:
    """Count one more attempt; None if another request was faster."""
    claimed = db.execute(
        update(SourceInvite)
        .where(SourceInvite.id == invite_id, SourceInvite.attempts == seen)
        .values(attempts=seen + 1)
    )
    db.commit()
    return seen + 1 if claimed.rowcount == 1 else None


def _keep(db: Session, invite_id: int, attempt: int, link: str) -> bool:
    kept = db.execute(
        update(SourceInvite)
        .where(SourceInvite.id == invite_id, SourceInvite.attempts == attempt)
        .values(link=secret_box.seal(link))
    )
    db.commit()
    return kept.rowcount == 1


def _spent(source: Source, inviter: User) -> AppError:
    return AppError(
        status.HTTP_409_CONFLICT,
        "app_invite_unavailable",
        "Ask whoever invited you to invite you again",
        app=source.name,
        name=inviter.display_name,
    )
