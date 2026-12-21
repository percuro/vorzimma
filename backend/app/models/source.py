"""The apps the overview shows (sources) and the keys it reads them with.

Keys are stored encrypted (app.services.secret_box, key from SECRETS_KEY), so a copy of the
database alone does not give them away. Only the last characters are kept in clear text, as a
hint that tells two keys apart.
"""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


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


class SourceKey(Base):
    """A person's own key for an app (pomale: each person reads their own habits)."""

    __tablename__ = "source_keys"
    __table_args__ = (UniqueConstraint("user_id", "source_id", name="uq_source_keys_user_source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True)
    secret: Mapped[str] = mapped_column(Text, nullable=False)
    hint: Mapped[str] = mapped_column(String(8), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    source: Mapped[Source] = relationship(back_populates="keys")
