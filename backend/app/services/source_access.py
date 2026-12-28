"""The apps in their order; with which key a person reads one, and which household there.

An app that somebody has connected is read with that key: it is theirs, may do what they confirmed,
and names the household they chose. Without one, kochma and machma are read with the household's key,
which an admin entered; every other app has no key then. A connected key the app refuses is shown as
refused, not covered up by the household's: the person connected it, and only they can do it again.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.source import Source, SourceKey
from app.services.source_kinds import KINDS, KeyHolder


def ordered(db: Session, *, enabled_only: bool = False) -> list[Source]:
    query = select(Source).order_by(Source.position, Source.id)
    if enabled_only:
        query = query.where(Source.enabled.is_(True))
    return list(db.scalars(query))


@dataclass(frozen=True)
class Access:
    # Encrypted; None = there is no key
    sealed: str | None
    # The household's number in the app; None = nobody has chosen one, or the app has none
    group_id: int | None
    # Whose key it is, or would be: who can do something about it when the app refuses it
    holder: KeyHolder | None
    # What a connected key may do; None = the household's key, or one that was entered by hand
    scopes: list[str] | None = None


def access_of(source: Source, own: SourceKey | None) -> Access:
    """`own`: the person's key for this app, if there is one."""
    personal = KINDS[source.kind].key_holder == "person"
    if own is not None and (own.connected or personal):
        return Access(
            sealed=own.secret,
            group_id=own.group_id if own.group_id is not None else source.group_id,
            holder="person",
            scopes=own.scope_list,
        )
    return Access(
        sealed=None if personal else source.household_key,
        group_id=source.group_id,
        holder=KINDS[source.kind].key_holder,
    )
