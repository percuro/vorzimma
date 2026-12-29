from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import LOCALE_PATTERN, Email, RoleLiteral
from app.schemas.oidc import OidcMeta

PurposeLiteral = Literal["signup", "password_reset", "verify_email", "registration"]
KindLiteral = PurposeLiteral


class InvitationCreate(BaseModel):
    role: RoleLiteral = "user"
    # e.g. "for Anna", so the admin can tell open invitations apart
    note: str | None = Field(default=None, max_length=80)
    # Send the link to this address as well (needs e-mail on the instance)
    email: Email | None = None
    # The apps the person gets as well (GET /admin/invitations/apps says which can be chosen)
    source_ids: list[int] = Field(default_factory=list, max_length=20)

    @field_validator("note")
    @classmethod
    def strip_note(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None


class InvitationCreated(BaseModel):
    id: int
    purpose: PurposeLiteral
    # Shown only now; the token is only stored as a hash
    url: str
    expires_at: datetime
    email_sent: bool = False


class PasswordResetCreate(BaseModel):
    # Mail the link to the account's confirmed address instead of only showing it
    send_email: bool = False


class InvitationRead(BaseModel):
    id: int
    purpose: PurposeLiteral
    role: RoleLiteral | None
    note: str | None
    # signup: the address the link was sent to
    email: str | None = None
    # password_reset: the account whose password is set
    target_username: str | None
    created_by_username: str | None
    # signup: the apps that come with it
    apps: list[str] = []
    created_at: datetime
    expires_at: datetime


class InvitationToken(BaseModel):
    token: str = Field(min_length=1, max_length=200)


class InvitationInfo(BaseModel):
    kind: KindLiteral
    # password_reset, registration: the account
    username: str | None = None
    # verify_email, registration: the address being confirmed
    email: str | None = None
    # signup: the apps that come with it
    apps: list[str] = []
    expires_at: datetime


class InvitationAccept(BaseModel):
    token: str = Field(min_length=1, max_length=200)
    # New account (signup)
    username: str | None = Field(default=None, max_length=80)
    display_name: str | None = Field(default=None, max_length=80)
    # New account or password reset
    password: str | None = Field(default=None, max_length=256)
    locale: str | None = Field(default=None, pattern=LOCALE_PATTERN)


class InvitationAccepted(BaseModel):
    kind: KindLiteral


class OperatorLinks(BaseModel):
    imprint_url: str | None
    privacy_url: str | None
    terms_url: str | None


class MetaRead(BaseModel):
    version: str
    registration: Literal["invite", "open"]
    setup_needed: bool
    links: OperatorLinks
    # E-mail is set up: forgotten password, addresses, links by mail
    mail: bool
    # Passwords can be used (PASSWORD_LOGIN), and the OIDC provider if one is set up
    password_login: bool = True
    oidc: OidcMeta | None = None
    # Other apps can sign people in with their account here (LOGIN_PROVIDER)
    login_provider: bool = False
    # Web Push: the key the browser subscribes with; None when it is switched off (PUSH=off)
    vapid_public_key: str | None = None
