"""The apps that may sign people in here (provider_service.py), kept by the admins."""

import secrets

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_public_url
from app.errors import AppError
from app.models.provider import ProviderClient
from app.models.source import Source
from app.models.user import User
from app.schemas.provider import ClientCreate, ClientRead, ClientSecret, ClientUpdate
from app.services import security_log
from app.services.auth_service import AuthService
from app.services.source_kinds import KINDS

MAX_CLIENTS = 40
# Where every app of the suite takes the answer of its login provider
CALLBACK = "/api/v1/auth/oidc/callback"


def read(client: ProviderClient) -> ClientRead:
    return ClientRead.model_validate(client, from_attributes=True)


def list_all(db: Session) -> list[ClientRead]:
    return [read(client) for client in db.scalars(select(ProviderClient).order_by(ProviderClient.name))]


def _get(db: Session, client_id: int) -> ProviderClient:
    client = db.get(ProviderClient, client_id)
    if client is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "client_not_found", "App not found")
    return client


def _with_secret(db: Session, client: ProviderClient) -> ClientSecret:
    secret = secrets.token_urlsafe(32)
    client.secret_hash = AuthService.hash_token(secret)
    db.commit()
    db.refresh(client)
    return ClientSecret(client=read(client), issuer=get_public_url(), client_secret=secret)


def create(db: Session, admin: User, data: ClientCreate) -> ClientSecret:
    if db.scalar(select(func.count()).select_from(ProviderClient)) >= MAX_CLIENTS:
        raise AppError(status.HTTP_409_CONFLICT, "clients_full", f"At most {MAX_CLIENTS} apps", max=MAX_CLIENTS)
    name, redirect_uri = data.name, data.redirect_uri
    if data.source_id is not None:
        source = db.get(Source, data.source_id)
        if source is None or KINDS[source.kind].feed:
            raise AppError(status.HTTP_404_NOT_FOUND, "source_not_found", "App not found")
        name = name or source.name
        redirect_uri = redirect_uri or source.public_url + CALLBACK
    client = ProviderClient(
        client_id=secrets.token_urlsafe(16),
        name=name,
        secret_hash="",
        redirect_uri=redirect_uri,
        requires_pkce=data.requires_pkce,
        source_id=data.source_id,
    )
    db.add(client)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status.HTTP_409_CONFLICT, "client_exists", "This app can sign in here already") from exc
    security_log.record(db, "provider.client_added", actor=admin, commit=False, app=name)
    return _with_secret(db, client)


def change(db: Session, admin: User, client_id: int, data: ClientUpdate) -> ClientRead:
    client = _get(db, client_id)
    changed = []
    for field in ("name", "redirect_uri", "requires_pkce"):
        value = getattr(data, field)
        if value is not None and value != getattr(client, field):
            setattr(client, field, value)
            changed.append(field)
    if changed:
        security_log.record(
            db, "provider.client_changed", actor=admin, commit=False, app=client.name, fields=sorted(changed)
        )
        db.commit()
        db.refresh(client)
    return read(client)


def renew_secret(db: Session, admin: User, client_id: int) -> ClientSecret:
    """The secret before stops working at once."""
    client = _get(db, client_id)
    security_log.record(db, "provider.client_secret", actor=admin, commit=False, app=client.name)
    return _with_secret(db, client)


def remove(db: Session, admin: User, client_id: int) -> None:
    """Nobody can sign in to this app from here any more; whoever is logged in there stays so."""
    client = _get(db, client_id)
    security_log.record(db, "provider.client_removed", actor=admin, commit=False, app=client.name)
    db.delete(client)
    db.commit()


def follow(source: Source, before: str) -> None:
    """The app has moved to another address (source_service.py): so has the way back to it, unless
    somebody has entered one by hand. The caller commits."""
    client = source.provider_client
    if client is not None and client.redirect_uri == before + CALLBACK:
        client.redirect_uri = source.public_url + CALLBACK
