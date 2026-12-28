"""This app as a login provider for others (LOGIN_PROVIDER, provider_service.py): the apps that may
use it, the sign-ins under way, and the keys its answers are signed with."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base
from app.models.user import User


class ProviderClient(Base):
    """An app that may sign people in here. An admin adds it, so nobody is asked to agree again."""

    __tablename__ = "provider_clients"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    client_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    # Only the SHA-256 of a long random secret; shown once when it is made
    secret_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    # Exactly one, compared character by character
    redirect_uri: Mapped[str] = mapped_column(String(500), nullable=False)
    # Off only for an app that cannot do PKCE (docs/login-provider.md)
    requires_pkce: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    # One of the apps in the overview; NULL = any other app
    source_id: Mapped[int | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"), nullable=True, unique=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    # The last time somebody signed in to it
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ProviderGrant(Base):
    """One sign-in: the code the browser takes to the app, and the token the app gets for it.

    Ends with the session it was made in: whoever logs out, or is logged out, takes it along.
    """

    __tablename__ = "provider_grants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    client_id: Mapped[int] = mapped_column(
        ForeignKey("provider_clients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("user_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Hashes only, like a session's token
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    code_expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    # Set once: the second one to come with the code ends the whole sign-in
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # What the code is bound to
    redirect_uri: Mapped[str] = mapped_column(String(500), nullable=False)
    code_challenge: Mapped[str | None] = mapped_column(String(64), nullable=True)
    nonce: Mapped[str | None] = mapped_column(String(500), nullable=True)
    scope: Mapped[str] = mapped_column(String(200), nullable=False)
    # When the person last proved who they are
    auth_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    token_expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    client: Mapped[ProviderClient] = relationship()
    user: Mapped[User] = relationship()


class ProviderKey(Base):
    """A key the answers are signed with, encrypted with SECRETS_KEY (signing_keys.py)."""

    __tablename__ = "provider_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # The public name of the key: its thumbprint (RFC 7638)
    kid: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    secret: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
