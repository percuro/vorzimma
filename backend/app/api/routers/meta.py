from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app import __version__
from app.config import (
    get_oidc_settings,
    get_operator_links,
    get_registration_mode,
    login_provider_enabled,
    mail_enabled,
    password_login_enabled,
)
from app.db.database import get_db
from app.schemas.invitation import MetaRead
from app.schemas.oidc import OidcMeta
from app.services import push, setup_service

router = APIRouter()


@router.get("/meta", response_model=MetaRead)
def meta(db: Session = Depends(get_db)):
    """Public facts the app needs: registration mode, operator links, e-mail, the provider."""
    oidc = get_oidc_settings()
    return MetaRead(
        version=__version__,
        registration=get_registration_mode(),
        setup_needed=setup_service.needs_setup(db),
        links=get_operator_links(),
        mail=mail_enabled(),
        password_login=password_login_enabled(),
        oidc=OidcMeta(label=oidc.label) if oidc is not None else None,
        login_provider=login_provider_enabled(),
        vapid_public_key=push.vapid_public_key(db),
    )
