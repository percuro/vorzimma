from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base
from app.models.user import User


class Display(Base):
    """A screen on the wall: shows meals, tasks and appointments without anybody being logged in.

    It is no account. A one-time code lets one device in, and that device can read `/v1/display` and
    nothing else. What it shows is read the way the admin who set it up reads it, so it ends with
    their account. Only hashes of the code and of the device's token are stored.
    """

    __tablename__ = "displays"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Where it hangs, e.g. "Küche"
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    created_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # The code that lets a device in; empty once it was used
    code_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    code_expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # The device's cookie; empty until the first one is let in. A new code replaces the device before
    token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    # Only to tell the devices apart, as with sessions; no IP address
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Updated at most every few minutes, not on every request
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    created_by: Mapped[User] = relationship()
