from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator, model_validator

from app.services.calendar_feed import MAX_ADDRESS, feed_address
from app.services.source_kinds import KINDS, KeyHolder, KindLiteral


def app_address(value: str | None) -> str | None:
    """An app's address: http(s), a host, nothing else (no path, query, fragment or login)."""
    if value is None:
        return None
    value = value.strip().rstrip("/")
    if not value:
        return None
    parts = urlsplit(value)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise ValueError("must start with http:// or https:// and name a host")
    if parts.username is not None or parts.password is not None:
        raise ValueError("must not contain a login")
    if parts.path not in {"", "/"} or parts.query or parts.fragment:
        raise ValueError("must be only the address of the app, without a path")
    try:
        parts.port  # noqa: B018 (raises for a port that is not a number)
    except ValueError as exc:
        raise ValueError("has an invalid port") from exc
    return f"{parts.scheme}://{parts.netloc}"


class SourceCreate(BaseModel):
    kind: KindLiteral
    name: str = Field(min_length=1, max_length=40)
    # Every app has one; a calendar has none
    public_url: str = Field(default="", max_length=255)
    # Only a calendar, and required there: the address it is read from. Kept like a key, never shown again
    address: str | None = Field(default=None, max_length=MAX_ADDRESS)
    # Where the server reads the data; empty = the public address
    internal_url: str | None = Field(default=None, max_length=255)
    # kochma, machma, fahrma: the household's number there (a group in those apps)
    group_id: int | None = Field(default=None, ge=1)
    enabled: bool = True
    # The app logs in through the same provider as the overview (opened with ?via=provider)
    pass_login: bool = False

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value

    @field_validator("public_url")
    @classmethod
    def check_public(cls, value: str) -> str:
        return app_address(value) or ""

    @field_validator("internal_url")
    @classmethod
    def check_internal(cls, value: str | None) -> str | None:
        return app_address(value)

    @field_validator("address")
    @classmethod
    def check_address(cls, value: str | None) -> str | None:
        return feed_address(value) if value is not None else None

    @model_validator(mode="after")
    def one_address(self) -> "SourceCreate":
        if KINDS[self.kind].feed:
            if self.address is None:
                raise ValueError("a calendar needs its address")
        elif not self.public_url:
            raise ValueError("public_url must not be empty")
        return self


class SourceUpdate(BaseModel):
    """Only what is sent changes; internal_url and group_id can be cleared with null."""

    name: str | None = Field(default=None, min_length=1, max_length=40)
    public_url: str | None = Field(default=None, max_length=255)
    internal_url: str | None = Field(default=None, max_length=255)
    group_id: int | None = Field(default=None, ge=1)
    enabled: bool | None = None
    pass_login: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        return SourceCreate.strip_name(value) if value is not None else None

    @field_validator("public_url")
    @classmethod
    def check_public(cls, value: str | None) -> str | None:
        if value is None:
            return None
        checked = app_address(value)
        if checked is None:
            raise ValueError("must not be empty")
        return checked

    @field_validator("internal_url")
    @classmethod
    def check_internal(cls, value: str | None) -> str | None:
        return app_address(value)


class SourceOrder(BaseModel):
    # Every source's id, in the new order
    ids: list[int] = Field(max_length=100)


class SourceAdminRead(BaseModel):
    id: int
    kind: KindLiteral
    name: str
    public_url: str
    internal_url: str | None
    group_id: int | None
    enabled: bool
    pass_login: bool
    position: int
    # Who enters the key; None = the app has no data for the overview yet
    key_holder: KeyHolder | None
    # kochma, machma: the household's key is set (only its last characters are shown); a calendar:
    # its address is set (only the host is shown)
    household_key_hint: str | None
    # pomale, fahrma: how many people have entered their key
    person_keys: int


class AppState(BaseModel):
    """Whether an app answers its health check, for the administration."""

    id: int
    reachable: bool
    # As the app reports it; None when it does not say or cannot be reached
    version: str | None
    # Why not: it took too long, it cannot be reached or is not healthy, or the answer is not a health
    # check. Only a calendar: refused, moved to another address, no address, or one that is unreadable
    # since SECRETS_KEY changed
    reason: Literal["timeout", "unreachable", "invalid", "unauthorized", "moved", "no_address", "key_unreadable"] | None
    # The app is marked as logging in through the same provider but is too old to do so
    warning: Literal["pass_login_too_old"] | None
    needs_version: str | None


class KeyWrite(BaseModel):
    key: str = Field(min_length=8, max_length=200)

    @field_validator("key")
    @classmethod
    def plain_key(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 8 or any(char.isspace() or not char.isprintable() for char in value):
            raise ValueError("must be the key as the app showed it, without spaces")
        return value


class HouseholdKeyWrite(KeyWrite):
    # Also a calendar's address, which may be longer than any key
    key: str = Field(min_length=8, max_length=MAX_ADDRESS)


class ConnectStart(BaseModel):
    # The app's page where the person confirms; the browser goes there
    url: str


class ConnectOptions(BaseModel):
    # An admin also wants to bring others into the app from here: the app asks for that as well
    invite: bool = False
    # The person was invited but has an access of their own there
    own_access: bool = False


class InvitableApp(BaseModel):
    """An app an invitation can bring along."""

    source_id: int
    kind: KindLiteral
    name: str
    # The admin who asks agreed to it in the app; otherwise they have to connect it for that first
    allowed: bool
    # The household there that the invited person gets into
    group_name: str | None = None


class PersonApp(BaseModel):
    source_id: int
    state: Literal["connected", "invited"]


class PersonAppsWrite(BaseModel):
    source_ids: list[int] = Field(max_length=20)


class ConnectFinish(BaseModel):
    """What the app sent the person back with."""

    state: str = Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")
    # None: not confirmed there
    code: str | None = Field(default=None, pattern=r"^[A-Za-z0-9._~-]{16,200}$")


class KeyRemoved(BaseModel):
    # The key in the app: withdrawn there as well; kept, because it was made there by hand; or the app
    # did not answer, and it is still listed there
    in_app: Literal["withdrawn", "kept", "unreachable"]


class AccountKeyRead(BaseModel):
    """An app as a person sees it in the profile: whose key it needs and whether there is one."""

    source_id: int
    kind: KindLiteral
    name: str
    public_url: str
    # Where the dock opens the app for this person: public_url, or with ?via=provider
    open_url: str
    key_holder: KeyHolder | None
    # person: the own key; household: the household's key (set by an admin)
    has_key: bool
    # The last characters of the own key
    hint: str | None = None
    updated_at: datetime | None = None
    # Whether the app can be connected at all, and whether this person has
    connectable: bool = False
    connected: bool = False
    # Connected, but before the overview could do all it does now: connecting again adds the rest
    outdated: bool = False
    # The household the person chose in the app, and their name there
    group_name: str | None = None
    account_name: str | None = None
    # An admin brings the person into the app, and it is not connected yet: the admin's name
    invited_by: str | None = None
    # The connection may bring others into the app
    may_invite: bool = False
