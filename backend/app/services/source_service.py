"""The apps of the overview: admins add and arrange them and set the household's keys; every
person connects their own (connect_service.py) or enters a key by hand. Keys are stored encrypted
and never leave the server again."""

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models.source import Source, SourceKey
from app.models.user import User
from app.schemas.sources import AccountKeyRead, SourceAdminRead, SourceCreate, SourceUpdate
from app.services import (
    calendar_feed,
    connect_service,
    provider_clients,
    secret_box,
    security_log,
    source_invites,
    today_service,
)
from app.services.auth_service import utcnow
from app.services.connect_service import Revocable
from app.services.source_access import access_of, ordered
from app.services.source_kinds import KINDS, open_url

MAX_SOURCES = 20


def not_found() -> AppError:
    return AppError(status.HTTP_404_NOT_FOUND, "source_not_found", "App not found")


class SourceService:
    def __init__(self, db: Session):
        self.db = db

    # --- Admins -------------------------------------------------------------

    def list_admin(self) -> list[SourceAdminRead]:
        counts = dict(self.db.execute(select(SourceKey.source_id, func.count()).group_by(SourceKey.source_id)).all())
        return [self._admin_read(source, counts.get(source.id, 0)) for source in ordered(self.db)]

    def get(self, source_id: int) -> Source:
        source = self.db.get(Source, source_id)
        if source is None:
            raise not_found()
        return source

    def create(self, admin: User, data: SourceCreate) -> SourceAdminRead:
        if (self.db.scalar(select(func.count()).select_from(Source)) or 0) >= MAX_SOURCES:
            raise AppError(status.HTTP_409_CONFLICT, "limit_reached", f"At most {MAX_SOURCES} apps", max=MAX_SOURCES)
        kind = KINDS[data.kind]
        position = (self.db.scalar(select(func.max(Source.position))) or 0) + 1
        source = Source(
            kind=data.kind,
            name=data.name,
            public_url="" if kind.feed else data.public_url,
            internal_url=None if kind.feed else data.internal_url,
            group_id=data.group_id if kind.needs_group else None,
            household_key=secret_box.seal(data.address) if kind.feed else None,
            enabled=data.enabled,
            pass_login=data.pass_login and not kind.feed,
            position=position,
        )
        self.db.add(source)
        self.db.flush()
        security_log.record(self.db, "admin.app_added", actor=admin, commit=False, app=source.name, kind=source.kind)
        self.db.commit()
        return self._read_one(source)

    def update(self, admin: User, source_id: int, data: SourceUpdate) -> SourceAdminRead:
        source = self.get(source_id)
        sent = data.model_fields_set
        changed: list[str] = []
        address = source.public_url
        # A calendar is only a name and an address (set_household_key)
        feed = KINDS[source.kind].feed
        for field in ("name", "enabled") if feed else ("name", "public_url", "enabled", "pass_login"):
            value = getattr(data, field)
            if field in sent and value is not None and value != getattr(source, field):
                setattr(source, field, value)
                changed.append(field)
        if "internal_url" in sent and not feed and data.internal_url != source.internal_url:
            source.internal_url = data.internal_url
            changed.append("internal_url")
        if "group_id" in sent and KINDS[source.kind].needs_group and data.group_id != source.group_id:
            source.group_id = data.group_id
            changed.append("group_id")
        if "public_url" in changed:
            provider_clients.follow(source, address)
        if changed:
            source.updated_at = utcnow()
            security_log.record(
                self.db, "admin.app_changed", actor=admin, commit=False, app=source.name, fields=sorted(changed)
            )
            self.db.commit()
            # A new address or household: what was read before no longer applies
            today_service.forget(source_id=source.id)
        return self._read_one(source)

    def reorder(self, ids: list[int]) -> list[SourceAdminRead]:
        sources = {source.id: source for source in ordered(self.db)}
        if sorted(ids) != sorted(sources):
            raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "order_incomplete", "Send every app exactly once")
        for position, source_id in enumerate(ids, start=1):
            sources[source_id].position = position
        self.db.commit()
        return self.list_admin()

    def delete(self, admin: User, source_id: int) -> list[Revocable]:
        """Returns the keys people got by connecting the app, to withdraw them there as well."""
        source = self.get(source_id)
        connected = connect_service.all_revocable(self.db, source_id=source_id)
        security_log.record(self.db, "admin.app_removed", actor=admin, commit=False, app=source.name)
        self.db.delete(source)
        self.db.commit()
        today_service.forget(source_id=source_id)
        return connected

    def set_household_key(self, admin: User, source_id: int, key: str) -> SourceAdminRead:
        source = self.get(source_id)
        if KINDS[source.kind].key_holder != "household":
            raise AppError(status.HTTP_409_CONFLICT, "no_household_key", "This app uses a key per person")
        if KINDS[source.kind].feed:
            try:
                source.household_key = secret_box.seal(calendar_feed.feed_address(key))
            except ValueError as exc:
                raise AppError(
                    status.HTTP_422_UNPROCESSABLE_CONTENT, "calendar_address_invalid", f"The address {exc}"
                ) from exc
            security_log.record(
                self.db, "admin.app_changed", actor=admin, commit=False, app=source.name, fields=["address"]
            )
        else:
            source.household_key = secret_box.seal(key)
            source.household_key_hint = secret_box.hint(key)
            security_log.record(self.db, "admin.app_key_set", actor=admin, commit=False, app=source.name)
        source.updated_at = utcnow()
        self.db.commit()
        today_service.forget(source_id=source.id)
        return self._read_one(source)

    def remove_household_key(self, admin: User, source_id: int) -> SourceAdminRead:
        source = self.get(source_id)
        if source.household_key is not None:
            source.household_key = None
            source.household_key_hint = None
            source.updated_at = utcnow()
            security_log.record(self.db, "admin.app_key_removed", actor=admin, commit=False, app=source.name)
            self.db.commit()
            today_service.forget(source_id=source.id)
        return self._read_one(source)

    # --- Every person -------------------------------------------------------

    def list_for(self, user: User) -> list[AccountKeyRead]:
        own = {key.source_id: key for key in self.db.scalars(select(SourceKey).where(SourceKey.user_id == user.id))}
        invited = source_invites.inviters(self.db, user)
        result = []
        for source in ordered(self.db, enabled_only=True):
            if KINDS[source.kind].feed:
                # Nothing a person could open or enter
                continue
            kind = KINDS[source.kind]
            holder = kind.key_holder
            key = own.get(source.id)
            result.append(
                AccountKeyRead(
                    source_id=source.id,
                    kind=source.kind,
                    name=source.name,
                    public_url=source.public_url,
                    open_url=open_url(source, user, access_of(source, key).group_id),
                    key_holder=holder,
                    has_key=key is not None if holder == "person" else source.household_key is not None,
                    hint=key.hint if key is not None else None,
                    updated_at=key.updated_at if key is not None else None,
                    connectable=bool(kind.connect),
                    connected=key is not None and key.connected,
                    outdated=key is not None and key.connected and not set(kind.connect) <= set(key.scope_list or []),
                    group_name=key.group_name if key is not None else None,
                    account_name=key.account_name if key is not None else None,
                    invited_by=invited.get(source.id) if key is None or not key.connected else None,
                    may_invite=source_invites.may_invite(key),
                )
            )
        return result

    def set_own_key(self, user: User, source_id: int, key: str) -> tuple[AccountKeyRead, list[Revocable]]:
        """A key entered by hand. Returns the connected one it replaces, to withdraw it in the app."""
        source = self._enabled(source_id)
        if KINDS[source.kind].key_holder != "person":
            raise AppError(status.HTTP_409_CONFLICT, "no_personal_key", "This app has no key per person")
        row = self._own(user, source.id)
        before = connect_service.revocable(source, row) if row is not None else None
        if row is None:
            row = SourceKey(user_id=user.id, source_id=source.id, secret="", hint="")
            self.db.add(row)
        row.secret = secret_box.seal(key)
        row.hint = secret_box.hint(key)
        row.scopes = row.group_id = row.group_name = row.account_name = None
        row.updated_at = utcnow()
        security_log.record(self.db, "account.app_key_set", actor=user, target=user, commit=False, app=source.name)
        self.db.commit()
        today_service.forget(source_id=source.id, user_id=user.id)
        return self.read_own(user, source.id), [before] if before is not None else []

    def read_own(self, user: User, source_id: int) -> AccountKeyRead:
        return next(item for item in self.list_for(user) if item.source_id == source_id)

    def remove_own_key(self, user: User, source_id: int) -> list[Revocable]:
        """Returns the key to withdraw in the app, if the person got it by connecting."""
        source = self._enabled(source_id)
        row = self._own(user, source.id)
        if row is None:
            return []
        before = connect_service.revocable(source, row)
        event = "account.app_disconnected" if row.connected else "account.app_key_removed"
        self.db.delete(row)
        security_log.record(self.db, event, actor=user, target=user, commit=False, app=source.name)
        self.db.commit()
        today_service.forget(source_id=source.id, user_id=user.id)
        return [before] if before is not None else []

    def _enabled(self, source_id: int) -> Source:
        source = self.db.get(Source, source_id)
        if source is None or not source.enabled:
            raise not_found()
        return source

    def _own(self, user: User, source_id: int) -> SourceKey | None:
        return self.db.scalars(
            select(SourceKey).where(SourceKey.user_id == user.id, SourceKey.source_id == source_id)
        ).first()

    # --- Reading ------------------------------------------------------------

    def _read_one(self, source: Source) -> SourceAdminRead:
        count = self.db.scalar(select(func.count()).select_from(SourceKey).where(SourceKey.source_id == source.id))
        return self._admin_read(source, count or 0)

    @staticmethod
    def _admin_read(source: Source, person_keys: int) -> SourceAdminRead:
        hint = source.household_key_hint
        if KINDS[source.kind].feed and source.household_key is not None:
            address = secret_box.unseal(source.household_key)
            hint = calendar_feed.host_of(address) if address is not None else "?"
        return SourceAdminRead(
            id=source.id,
            kind=source.kind,
            name=source.name,
            public_url=source.public_url,
            internal_url=source.internal_url,
            group_id=source.group_id,
            enabled=source.enabled,
            pass_login=source.pass_login,
            position=source.position,
            key_holder=KINDS[source.kind].key_holder,
            household_key_hint=hint,
            person_keys=person_keys,
        )
