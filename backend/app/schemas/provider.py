"""This app as a login provider: what its own pages ask and get. What the apps send and get is
OpenID Connect and does not go through these (provider_service.py)."""

from datetime import datetime
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator, model_validator

MAX_REDIRECT = 500


def redirect_address(value: str) -> str:
    """Where a code goes: compared character by character later on, so it is kept as it was typed."""
    value = value.strip()
    parts = urlsplit(value)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise ValueError("must start with http:// or https:// and name a host")
    if parts.username is not None or parts.password is not None:
        raise ValueError("must not contain a login")
    if "#" in value:
        raise ValueError("must not contain a fragment")
    if not value.isascii() or any(char.isspace() or not char.isprintable() for char in value):
        raise ValueError("must not contain spaces or special characters")
    try:
        parts.port  # noqa: B018 (raises for a port that is not a number)
    except ValueError as exc:
        raise ValueError("has an invalid port") from exc
    return value


def _name(value: str) -> str:
    value = " ".join(value.split())
    if not value:
        raise ValueError("must not be empty")
    return value


class ClientCreate(BaseModel):
    """One of the apps in the overview (`source_id`), or any other with its name and address."""

    source_id: int | None = Field(default=None, ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=80)
    redirect_uri: str | None = Field(default=None, max_length=MAX_REDIRECT)
    # Off only for an app that cannot do PKCE
    requires_pkce: bool = True

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        return _name(value) if value is not None else None

    @field_validator("redirect_uri")
    @classmethod
    def check_redirect(cls, value: str | None) -> str | None:
        return redirect_address(value) if value is not None else None

    @model_validator(mode="after")
    def enough(self) -> "ClientCreate":
        if self.source_id is None and (self.name is None or self.redirect_uri is None):
            raise ValueError("name and redirect_uri are required without source_id")
        return self


class ClientUpdate(BaseModel):
    """Only what is sent changes."""

    name: str | None = Field(default=None, min_length=1, max_length=80)
    redirect_uri: str | None = Field(default=None, max_length=MAX_REDIRECT)
    requires_pkce: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        return _name(value) if value is not None else None

    @field_validator("redirect_uri")
    @classmethod
    def check_redirect(cls, value: str | None) -> str | None:
        return redirect_address(value) if value is not None else None


class ClientRead(BaseModel):
    id: int
    name: str
    client_id: str
    redirect_uri: str
    requires_pkce: bool
    # The app in the overview it belongs to
    source_id: int | None
    created_at: datetime
    # The last sign-in
    last_used_at: datetime | None


class ClientSecret(BaseModel):
    """What the app needs to be told. The secret is shown only now; stored as a hash."""

    client: ClientRead
    issuer: str
    client_secret: str


class SigninAsk(BaseModel):
    # As it came in the fragment of /signin
    request: str = Field(min_length=1, max_length=16_000)


class SigninRead(BaseModel):
    # The app the person is about to sign in to
    app: str
    # Already logged in: the page goes on without asking
    ready: bool
    # A username the app suggests
    login_hint: str | None
