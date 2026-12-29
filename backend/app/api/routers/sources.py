"""The apps of the overview: admins manage them (/admin/apps), every person their own keys
(/account/keys), by connecting an app or by hand. Keys are write-only: no answer ever contains one."""

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_admin, require_user
from app.api.routers.today import get_transport
from app.db.database import get_db
from app.models.user import User
from app.schemas.sources import (
    AccountKeyRead,
    AppState,
    ConnectFinish,
    ConnectOptions,
    ConnectStart,
    HouseholdKeyWrite,
    KeyRemoved,
    KeyWrite,
    SourceAdminRead,
    SourceCreate,
    SourceOrder,
    SourceUpdate,
)
from app.services import app_state, connect_service
from app.services.source_service import SourceService

admin_router = APIRouter()
account_router = APIRouter()


@admin_router.get("", response_model=list[SourceAdminRead])
def list_sources(db: Session = Depends(get_db)):
    return SourceService(db).list_admin()


@admin_router.get("/state", response_model=list[AppState])
async def read_states(
    db: Session = Depends(get_db), transport: httpx.AsyncBaseTransport | None = Depends(get_transport)
):
    """Per app: whether it answers its health check and in which version it runs, kept a minute.
    Warns when an app marked as logging in through the same provider is too old for that."""
    return await app_state.states(db, transport)


@admin_router.post("", response_model=SourceAdminRead, status_code=status.HTTP_201_CREATED)
def create_source(data: SourceCreate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return SourceService(db).create(admin, data)


@admin_router.put("/order", response_model=list[SourceAdminRead])
def reorder_sources(data: SourceOrder, db: Session = Depends(get_db)):
    return SourceService(db).reorder(data.ids)


@admin_router.patch("/{source_id}", response_model=SourceAdminRead)
def update_source(
    source_id: int, data: SourceUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    return SourceService(db).update(admin, source_id, data)


@admin_router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_source(
    source_id: int,
    background: BackgroundTasks,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """The keys people got by connecting this app are withdrawn there as well."""
    background.add_task(connect_service.revoke, SourceService(db).delete(admin, source_id), transport)


@admin_router.put("/{source_id}/key", response_model=SourceAdminRead)
def set_household_key(
    source_id: int, data: HouseholdKeyWrite, admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    """The household's key for an app with one key for everybody (kochma, machma; scope read), or the
    new address of a calendar."""
    return SourceService(db).set_household_key(admin, source_id, data.key)


@admin_router.delete("/{source_id}/key", response_model=SourceAdminRead)
def remove_household_key(source_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return SourceService(db).remove_household_key(admin, source_id)


@account_router.get("", response_model=list[AccountKeyRead])
def list_keys(user: User = Depends(require_user), db: Session = Depends(get_db)):
    return SourceService(db).list_for(user)


@account_router.post("/connected", response_model=AccountKeyRead | None)
async def finish_connection(
    data: ConnectFinish,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """The person is back from the app, with a code that is exchanged for the key, or without one:
    then nothing is connected (null). `connection_expired`: too late, or not begun by this person."""
    if data.code is None:
        connect_service.drop(db, user, data.state)
        return None
    source_id = await connect_service.finish(db, user, data.state, data.code, transport)
    return SourceService(db).read_own(user, source_id)


@account_router.post("/{source_id}/connect", response_model=ConnectStart)
async def start_connection(
    source_id: int,
    options: ConnectOptions | None = None,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """Begin to connect an app: the page in the app where the person confirms it. Somebody an admin
    invited to it gets their account there on the same page."""
    options = options or ConnectOptions()
    url = await connect_service.start(
        db, user, source_id, transport, invite=options.invite, own_access=options.own_access
    )
    return ConnectStart(url=url)


@account_router.put("/{source_id}", response_model=AccountKeyRead)
def set_key(
    source_id: int,
    data: KeyWrite,
    background: BackgroundTasks,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """The person's own key for an app with a key per person, entered by hand (scope read)."""
    read, replaced = SourceService(db).set_own_key(user, source_id, data.key)
    background.add_task(connect_service.revoke, replaced, transport)
    return read


@account_router.delete("/{source_id}", response_model=KeyRemoved)
async def remove_key(
    source_id: int,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    transport: httpx.AsyncBaseTransport | None = Depends(get_transport),
):
    """Forget the person's own key. One they got by connecting is withdrawn in the app as well."""
    keys = SourceService(db).remove_own_key(user, source_id)
    if not keys:
        return KeyRemoved(in_app="kept")
    return KeyRemoved(in_app="withdrawn" if await connect_service.revoke(keys, transport) else "unreachable")
