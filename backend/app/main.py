from fastapi import Depends, FastAPI
from fastapi.openapi.utils import get_openapi

from app import __version__
from app.api.contract import INTERNAL_NOTE, STABILITY_KEY, is_stable
from app.api.dependencies.auth import require_admin, require_user
from app.api.routers.account import router as account_router
from app.api.routers.admin import router as admin_router
from app.api.routers.areas import router as areas_router
from app.api.routers.auth import router as auth_router
from app.api.routers.displays import admin_router as displays_router
from app.api.routers.displays import router as display_router
from app.api.routers.health import router as health_router
from app.api.routers.invitations import router as invitations_router
from app.api.routers.meta import router as meta_router
from app.api.routers.notifications import router as notifications_router
from app.api.routers.oidc import router as oidc_router
from app.api.routers.provider import admin_router as clients_router
from app.api.routers.provider import router as provider_router
from app.api.routers.setup import router as setup_router
from app.api.routers.sources import account_router as keys_router
from app.api.routers.sources import admin_router as apps_router
from app.api.routers.today import router as today_router
from app.api.routers.writes import router as writes_router
from app.config import APP_NAME, api_docs_enabled
from app.middleware.body_limit import limit_body
from app.middleware.csrf import enforce_csrf

# API docs only on request (API_DOCS=true); not public in production
_docs = api_docs_enabled()
app = FastAPI(
    title=f"{APP_NAME} API",
    version=__version__,
    docs_url="/docs" if _docs else None,
    redoc_url="/redoc" if _docs else None,
    openapi_url="/openapi.json" if _docs else None,
)
app.middleware("http")(enforce_csrf)
# Registered last, so it runs first: a large body is refused before anything reads it
app.middleware("http")(limit_body)

# Mounted under /api by app.web: /api/v1/today → /v1/today here
app.include_router(health_router)
app.include_router(meta_router, prefix="/v1", tags=["meta"])
app.include_router(setup_router, prefix="/v1/setup", tags=["setup"])
app.include_router(auth_router, prefix="/v1/auth", tags=["auth"])
app.include_router(oidc_router, prefix="/v1/auth/oidc", tags=["auth"])
# Other apps signing people in here (LOGIN_PROVIDER); 404 unless it is switched on
app.include_router(provider_router, prefix="/v1/oauth", tags=["provider"])
app.include_router(invitations_router, prefix="/v1/invites", tags=["invitations"])
protected = [Depends(require_user)]
app.include_router(account_router, prefix="/v1/account", tags=["account"], dependencies=protected)
app.include_router(notifications_router, prefix="/v1/account", tags=["notifications"], dependencies=protected)
app.include_router(keys_router, prefix="/v1/account/keys", tags=["keys"], dependencies=protected)
app.include_router(admin_router, prefix="/v1/admin", tags=["admin"], dependencies=[Depends(require_admin)])
app.include_router(apps_router, prefix="/v1/admin/apps", tags=["admin"], dependencies=[Depends(require_admin)])
app.include_router(displays_router, prefix="/v1/admin/displays", tags=["admin"], dependencies=[Depends(require_admin)])
app.include_router(clients_router, prefix="/v1/admin/clients", tags=["admin"], dependencies=[Depends(require_admin)])
# No session: a screen on the wall has a cookie of its own, good for this one page
app.include_router(display_router, prefix="/v1/display", tags=["display"])
app.include_router(today_router, prefix="/v1", tags=["today"], dependencies=protected)
app.include_router(writes_router, prefix="/v1/sources", tags=["today"], dependencies=protected)
app.include_router(areas_router, prefix="/v1/sources", tags=["areas"], dependencies=protected)


def build_openapi() -> dict:
    """The OpenAPI document, with every operation marked stable or internal (app/api/contract.py)."""
    if app.openapi_schema is not None:
        return app.openapi_schema
    schema = get_openapi(title=app.title, version=app.version, description=app.description, routes=app.routes)
    schema["servers"] = [{"url": "/api"}]
    for path, operations in schema["paths"].items():
        for method, operation in operations.items():
            stable = is_stable(method, path)
            operation[STABILITY_KEY] = "stable" if stable else "internal"
            if not stable:
                operation["description"] = f"{operation.get('description', '').strip()}\n\n{INTERNAL_NOTE}".strip()
    app.openapi_schema = schema
    return schema


app.openapi = build_openapi
