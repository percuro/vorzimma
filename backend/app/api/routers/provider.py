"""This app as a login provider (LOGIN_PROVIDER): the addresses of OpenID Connect, the question of
the page /signin, and the apps the admins let in. All of it is 404 while it is switched off."""

from collections.abc import Callable

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse, RedirectResponse, Response
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_admin
from app.config import get_public_url, login_provider_enabled
from app.db.database import get_db
from app.errors import AppError
from app.models.user import User
from app.schemas.provider import ClientCreate, ClientRead, ClientSecret, ClientUpdate, SigninAsk, SigninRead
from app.services import provider_clients, provider_service, signing_keys
from app.services.provider_service import OAuthError, ProviderService, SigninError

NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}


def switched_on() -> None:
    if not login_provider_enabled():
        raise AppError(status.HTTP_404_NOT_FOUND, "provider_off", "This instance is no login provider")


async def body_of(request: Request) -> bytes:
    """At most 64 KB (body_limit.py)."""
    return await request.body()


router = APIRouter(dependencies=[Depends(switched_on)])
admin_router = APIRouter(dependencies=[Depends(switched_on)])
# At the root of the site, not under /api (app/web.py)
discovery_router = APIRouter(dependencies=[Depends(switched_on)])


@discovery_router.get("/.well-known/openid-configuration", include_in_schema=False)
def discovery():
    return provider_service.discovery()


# --- The browser ----------------------------------------------------------------------------------


def _send(way: Callable[[], str]) -> Response:
    """On to the app or to the login page; an app that is not known gets nothing back."""
    try:
        target = way()
    except SigninError as exc:
        target = f"{get_public_url()}{provider_service.SIGNIN_PAGE}#error={exc.code}"
    return RedirectResponse(target, status_code=status.HTTP_303_SEE_OTHER, headers=NO_STORE)


@router.get("/authorize")
def authorize(request: Request, db: Session = Depends(get_db)):
    return _send(lambda: ProviderService(db).authorize(request, request.url.query))


@router.post("/authorize")
def authorize_form(request: Request, body: bytes = Depends(body_of)):
    """The same as a form (OpenID Connect Core 3.1.2.1). The browser comes back with GET: only then
    does it send the cookie of the session along."""
    query = body.decode("latin-1")
    if len(query) > provider_service.MAX_QUERY or not query.isascii() or any(char.isspace() for char in query):
        return _send(_refuse)
    return _send(lambda: f"{get_public_url()}/api/v1/oauth/authorize?{query}")


def _refuse() -> str:
    raise SigninError("signin_request_invalid")


@router.post("/request", response_model=SigninRead)
def describe(data: SigninAsk, request: Request, db: Session = Depends(get_db)):
    """For the page /signin: which app this is about, and whether anybody has to log in at all."""
    try:
        found = ProviderService(db).describe(request, data.request)
    except SigninError as exc:
        raise AppError(status.HTTP_400_BAD_REQUEST, exc.code, "This sign-in cannot go on") from exc
    return SigninRead(app=found.app, ready=found.ready, login_hint=found.login_hint)


@router.get("/continue")
def resume(request: Request, db: Session = Depends(get_db)):
    """Back from the login page. The parameter is read by hand: it may be long, and wrong ones are
    answered with the page as well."""
    return _send(lambda: ProviderService(db).resume(request, request.query_params.get("request", "")))


# --- The app's server -----------------------------------------------------------------------------


def _answer(call: Callable[[], dict]) -> Response:
    try:
        return JSONResponse(call(), headers=NO_STORE)
    except OAuthError as exc:
        return JSONResponse(
            {"error": exc.error, "error_description": exc.description},
            status_code=exc.status_code,
            headers={**NO_STORE, **exc.headers},
        )


@router.post("/token")
def token(request: Request, body: bytes = Depends(body_of), db: Session = Depends(get_db)):
    return _answer(lambda: ProviderService(db).exchange(request, body))


@router.get("/userinfo")
def userinfo(request: Request, db: Session = Depends(get_db)):
    return _answer(lambda: ProviderService(db).userinfo(request, None))


@router.post("/userinfo")
def userinfo_form(request: Request, body: bytes = Depends(body_of), db: Session = Depends(get_db)):
    return _answer(lambda: ProviderService(db).userinfo(request, body))


@router.get("/jwks")
def jwks(db: Session = Depends(get_db)):
    return signing_keys.public(db)


# --- The admins -----------------------------------------------------------------------------------


@admin_router.get("", response_model=list[ClientRead])
def list_clients(db: Session = Depends(get_db)):
    return provider_clients.list_all(db)


@admin_router.post("", response_model=ClientSecret, status_code=status.HTTP_201_CREATED)
def add_client(data: ClientCreate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """The answer holds the secret, once."""
    return provider_clients.create(db, admin, data)


@admin_router.patch("/{client_id}", response_model=ClientRead)
def change_client(
    client_id: int, data: ClientUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    return provider_clients.change(db, admin, client_id, data)


@admin_router.post("/{client_id}/secret", response_model=ClientSecret)
def renew_secret(client_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return provider_clients.renew_secret(db, admin, client_id)


@admin_router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_client(client_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    provider_clients.remove(db, admin, client_id)
