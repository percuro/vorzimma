from datetime import datetime

from pydantic import BaseModel

from app.schemas.auth import RoleLiteral


class AdminUserRead(BaseModel):
    """What an instance admin sees about an account: never its keys for the apps."""

    id: int
    username: str
    display_name: str
    # Confirmed address, so admins can reach the person and mail a reset link
    email: str | None = None
    role: RoleLiteral
    is_active: bool
    created_at: datetime
    last_seen_at: datetime | None
    # False = logs in through the OIDC provider only
    has_password: bool = True
    oidc_linked: bool = False


class AdminUserUpdate(BaseModel):
    role: RoleLiteral | None = None
    is_active: bool | None = None
