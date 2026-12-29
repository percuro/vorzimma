"""Self-service for the logged-in account: password, devices, data export, deletion."""

from datetime import timedelta

from fastapi import Request, Response, status
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.config import get_oidc_settings
from app.errors import AppError
from app.models.display import Display
from app.models.invitation import Invitation
from app.models.oidc_state import OidcLoginState
from app.models.provider import ProviderGrant
from app.models.push import PushSubscription
from app.models.source import SourceConnection, SourceInvite, SourceKey
from app.models.user import AUTH_OIDC, BACKDROPS, NO_PASSWORD, ROLE_USER, OidcIdentity, User
from app.repositories.auth_repository import AuthRepository
from app.schemas.auth import SessionRead
from app.services import connect_service, notification_service, security_log, source_invites
from app.services.auth_service import AccountError, AuthService, clear_session_cookie, require_password_login, utcnow
from app.services.client_address import client_ip
from app.services.connect_service import Revocable
from app.services.devices import describe_user_agent
from app.services.login_rate_limiter import login_rate_limiter

EXPORT_FORMAT = "account-export/1"
# Without a password, a sensitive change needs a login at the provider this recent
REAUTH_WINDOW = timedelta(minutes=10)


def anonymous_name(user_id: int) -> str:
    """Name of a deleted account; "Person" reads the same in German and English."""
    return f"Person {user_id}"


class AccountService:
    def __init__(self, db: Session):
        self.db = db
        self.repository = AuthRepository(db)

    # --- Password and devices -----------------------------------------------

    def confirm(self, user: User, password: str | None, request: Request, session_id: int) -> None:
        """Make sure it is really the account holder before a sensitive change.

        With a password: re-check it. Without one (OIDC only): the session must have logged in
        at the provider within the last few minutes, otherwise 403 reauth_required and the
        web app sends the person through the provider again.
        """
        if user.has_password:
            self.verify_password(user, password or "", request)
            return
        self.require_fresh_provider_login(user, session_id)

    def require_fresh_provider_login(self, user: User, session_id: int) -> None:
        """403 reauth_required unless this session logged in at the provider in the last few minutes."""
        session = self.repository.get_session_for_user(session_id, user.id)
        authenticated_at = (session.authenticated_at or session.created_at) if session is not None else None
        if (
            session is None
            or session.auth_method != AUTH_OIDC
            or authenticated_at is None
            or authenticated_at < utcnow() - REAUTH_WINDOW
        ):
            raise AppError(status.HTTP_403_FORBIDDEN, "reauth_required", "Log in at the provider again to confirm")

    def verify_password(self, user: User, password: str, request: Request) -> None:
        """Re-check the password before a sensitive change; limited like the login."""
        ip_address = client_ip(request)
        login_rate_limiter.check(user.username, ip_address)
        if not AuthService.verify_password(password, user.password_hash):
            security_log.record(self.db, "auth.confirm_failed", actor=user, target=user, request=request)
            security_log.count_failure(self.db, login_rate_limiter, user.username, request, target=user)
            # 403, not 401: the session is fine, only the confirmation failed
            raise AppError(status.HTTP_403_FORBIDDEN, "wrong_password", "The password is wrong")
        login_rate_limiter.record_success(user.username)

    def change_password(self, user: User, current: str | None, new: str, request: Request, session_id: int) -> None:
        """Change the password, or set a first one for an account that logs in through OIDC."""
        require_password_login()
        self.confirm(user, current, request, session_id)
        try:
            AuthService.check_password(new)
        except AccountError as exc:
            raise exc.to_http() from exc
        event = "account.password_changed" if user.has_password else "account.password_set"
        user.password_hash = AuthService.hash_password(new)
        security_log.record(self.db, event, actor=user, target=user, commit=False)
        self.db.commit()
        # Every other device has to log in again with the new password
        self.repository.delete_sessions(user.id, keep_session_id=session_id)

    def remove_password(self, user: User, session_id: int) -> None:
        """Log in with the provider only: the password stops working, other devices are logged out.

        Needs a fresh login at the provider, which also shows that the link works right now, so
        nobody locks themselves out. "Forgot password" by mail no longer applies to the account;
        an instance admin can still create a password-reset link.
        """
        if not user.has_password:
            raise AppError(status.HTTP_409_CONFLICT, "no_password", "This account has no password")
        if get_oidc_settings() is None or user.oidc_identity is None:
            raise AppError(
                status.HTTP_409_CONFLICT,
                "oidc_not_linked",
                "Link the account with the provider first; without a password it could not log in otherwise",
            )
        self.require_fresh_provider_login(user, session_id)
        user.password_hash = NO_PASSWORD
        security_log.record(self.db, "account.password_removed", actor=user, target=user, commit=False)
        self.db.commit()
        self.repository.delete_sessions(user.id, keep_session_id=session_id)

    def sessions(self, user: User, current_session_id: int) -> list[SessionRead]:
        return [
            SessionRead(
                id=session.id,
                created_at=session.created_at,
                last_seen_at=session.last_seen_at,
                device=describe_user_agent(session.user_agent),
                current=session.id == current_session_id,
                auth_method=session.auth_method,
            )
            for session in self.repository.list_sessions(user.id, utcnow())
        ]

    def revoke_session(self, user: User, session_id: int) -> None:
        session = self.repository.get_session_for_user(session_id, user.id)
        if session is None:
            raise AppError(status.HTTP_404_NOT_FOUND, "session_not_found", "Session not found")
        security_log.record(self.db, "account.sessions_revoked", actor=user, target=user, commit=False, count=1)
        self.repository.delete_session(session)

    def revoke_other_sessions(self, user: User, current_session_id: int) -> int:
        count = self.repository.delete_sessions(user.id, keep_session_id=current_session_id, commit=False)
        if count:
            security_log.record(self.db, "account.sessions_revoked", actor=user, target=user, commit=False, count=count)
        self.db.commit()
        return count

    # --- Deletion -----------------------------------------------------------

    def ensure_not_last_admin(self, user: User) -> None:
        if user.is_admin and user.is_active and self.repository.count_active_admins(exclude_user_id=user.id) == 0:
            raise AppError(
                status.HTTP_409_CONFLICT,
                "last_instance_admin",
                "The last active admin of this instance cannot be removed or demoted",
            )

    def delete_own(
        self, user: User, password: str | None, request: Request, response: Response, session_id: int
    ) -> list[Revocable]:
        self.confirm(user, password, request, session_id)
        connected = self.delete(user, actor=user, by="self")
        clear_session_cookie(response)
        return connected

    def delete(self, user: User, *, actor: User | None = None, by: str = "self") -> list[Revocable]:
        """Delete an account: login, sessions, keys for the apps, username, display name and
        language are removed. The row stays as an anonymous account for the security log. Returns the
        keys the person got by connecting apps, to withdraw them there as well."""
        self.ensure_not_last_admin(user)
        connected = connect_service.all_revocable(self.db, user_id=user.id)
        # Before the username is removed: the entry keeps it (for SECURITY_LOG_DAYS)
        security_log.record(self.db, "account.deleted", actor=actor, target=user, commit=False, by=by)
        # Open links of this account stop working
        self.db.execute(
            delete(Invitation).where(
                or_(Invitation.target_user_id == user.id, Invitation.created_by_user_id == user.id),
                Invitation.used_at.is_(None),
            )
        )
        self.db.execute(delete(SourceKey).where(SourceKey.user_id == user.id))
        self.db.execute(delete(SourceConnection).where(SourceConnection.user_id == user.id))
        # Apps offered to this account, and by it: nobody asks an app with its key any more
        self.db.execute(
            delete(SourceInvite).where(or_(SourceInvite.user_id == user.id, SourceInvite.inviter_id == user.id))
        )
        # A screen on the wall reads with this account's eyes
        self.db.execute(delete(Display).where(Display.created_by_user_id == user.id))
        # Devices with the message in the morning (they would go with the sessions as well)
        self.db.execute(delete(PushSubscription).where(PushSubscription.user_id == user.id))
        # Sign-ins to other apps under way
        self.db.execute(delete(ProviderGrant).where(ProviderGrant.user_id == user.id))
        self.repository.delete_sessions(user.id, commit=False)
        # The provider's subject could otherwise still log in to the empty account
        self.db.execute(delete(OidcIdentity).where(OidcIdentity.user_id == user.id))
        self.db.execute(delete(OidcLoginState).where(OidcLoginState.user_id == user.id))
        user.username = f"~deleted-{user.id}"  # "~" is not allowed in usernames, so it never collides
        user.display_name = anonymous_name(user.id)
        user.password_hash = NO_PASSWORD
        user.email = None
        user.subject = None
        user.locale = None
        user.backdrop = BACKDROPS[0]
        user.hide_amounts = False
        user.morning_hour = notification_service.DEFAULT_HOUR
        user.morning_sent_on = None
        user.role = ROLE_USER
        user.is_active = False
        user.last_seen_at = None
        user.deleted_at = utcnow()
        self.db.commit()
        return connected

    # --- Data export --------------------------------------------------------

    def export(self, user: User) -> dict:
        """Everything stored about the account itself ("my data"); its keys for the apps only by name."""
        uid = user.id

        return {
            "format": EXPORT_FORMAT,
            "exported_at": utcnow().isoformat(),
            "account": {
                "id": user.id,
                "username": user.username,
                "display_name": user.display_name,
                "locale": user.locale,
                "backdrop": user.backdrop,
                "hide_amounts": user.hide_amounts,
                "role": user.role,
                "created_at": user.created_at.isoformat() if user.created_at else None,
                "last_seen_at": user.last_seen_at.isoformat() if user.last_seen_at else None,
                "has_password": user.has_password,
                # The name of this account for apps that sign in here
                "provider_subject": user.subject,
            },
            "oidc": _oidc_export(user.oidc_identity),
            "sessions": [
                {
                    "created_at": session.created_at.isoformat(),
                    "last_seen_at": session.last_seen_at.isoformat() if session.last_seen_at else None,
                    "device": describe_user_agent(session.user_agent),
                    "auth_method": session.auth_method,
                }
                for session in self.repository.list_sessions(uid, utcnow())
            ],
            "app_keys": [
                {
                    "app": key.source.name,
                    "hint": key.hint,
                    "connected": key.connected,
                    "scopes": key.scope_list,
                    "household": key.group_name,
                    "name_in_app": key.account_name,
                    "updated_at": key.updated_at.isoformat(),
                }
                for key in self.db.scalars(select(SourceKey).where(SourceKey.user_id == uid)).all()
            ],
            "app_invitations": source_invites.export_rows(self.db, user),
            "notifications": notification_service.export_rows(self.db, user),
            "security_log": security_log.export_rows(self.db, user),
        }


def _oidc_export(link: OidcIdentity | None) -> dict | None:
    if link is None:
        return None
    return {
        "issuer": link.issuer,
        "subject": link.subject,
        "email": link.email,
        "preferred_username": link.preferred_username,
        "linked_at": link.created_at.isoformat(),
        "last_login_at": link.last_login_at.isoformat() if link.last_login_at else None,
    }
