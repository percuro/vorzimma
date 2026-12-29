"""The apps the overview shows (sources) and the keys it reads them with.

Keys are stored encrypted (app.services.secret_box, key from SECRETS_KEY), so a copy of the
database alone does not give them away. Only the last characters are kept in clear text, as a
hint that tells two keys apart.
"""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.provider import ProviderClient
    from app.models.user import User


class Source(Base):
    __tablename__ = "sources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Which app it is (app.services.source_kinds.KINDS): decides how today's data is read
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    # Shown on the card and under the icon, e.g. "kochma"
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    # Where people open the app (in the browser); empty for a calendar, which is no app
    public_url: Mapped[str] = mapped_column(String(255), nullable=False)
    # Where the server reads today's data, e.g. http://kochma:8000; NULL = the public address
    internal_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # kochma, machma, fahrma: the household (group) whose day is shown
    group_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Apps with one key for the household (kochma, machma): encrypted, and its last characters.
    # A calendar's address is its key; the hint stays empty (the end of an address may be secret)
    household_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    household_key_hint: Mapped[str | None] = mapped_column(String(8), nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="1")
    # The app logs in through the same provider: people linked to it open it with ?via=provider
    pass_login: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    keys: Mapped[list["SourceKey"]] = relationship(back_populates="source", cascade="all, delete-orphan")
    # The app signs people in here (LOGIN_PROVIDER, provider_clients.py)
    provider_client: Mapped["ProviderClient | None"] = relationship(uselist=False, viewonly=True)


class SourceKey(Base):
    """A person's own key for an app: entered by hand, or got from the app when the person connected
    it (connect_service.py)."""

    __tablename__ = "source_keys"
    __table_args__ = (UniqueConstraint("user_id", "source_id", name="uq_source_keys_user_source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True)
    secret: Mapped[str] = mapped_column(Text, nullable=False)
    hint: Mapped[str] = mapped_column(String(8), nullable=False)
    # What a connected key may do, separated by spaces; NULL = entered by hand, only the app knows
    scopes: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Connected: the household the person chose in the app, and their name there
    group_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    group_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    account_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    source: Mapped[Source] = relationship(back_populates="keys")

    @property
    def connected(self) -> bool:
        return self.scopes is not None

    @property
    def scope_list(self) -> list[str] | None:
        return self.scopes.split() if self.scopes is not None else None


class SourceInvite(Base):
    """An admin wants somebody to have an app as well (source_invites.py): when they connect it, the
    app is asked to let them in, with the admin's key. Gone once the app is connected."""

    __tablename__ = "source_invites"
    __table_args__ = (UniqueConstraint("user_id", "source_id", name="uq_source_invites_user_source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True)
    inviter_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    # How often the app was asked for a link; each can be used once
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # The link the person got last, encrypted like a key: the app takes it back when it makes the next one
    link: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    inviter: Mapped["User"] = relationship(foreign_keys=[inviter_id])


class SourceConnection(Base):
    """A connection somebody has begun: they are in the app now, to confirm it there. Used once."""

    __tablename__ = "source_connections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # The browser carries the state through the app and back; only its SHA-256 is kept
    state_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True)
    # The secret behind the code (PKCE), encrypted like a key: it never leaves the server
    verifier: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
