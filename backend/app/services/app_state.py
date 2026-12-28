"""Whether the apps of the household can be reached, and in which version they run.

For the administration only: each app is asked for its health check (`GET /api/health`, without a
key) at the address the overview reads it by, with a time limit, and the answer is kept a minute.
Nothing but "ok" and the version is taken from an answer; redirects are not followed, and no error
text of an app reaches the browser.

An app marked as "logs in through the same provider" must understand `?via=provider`. One that is
too old would show its own login page, so the administration says which version it needs
(source_kinds.KINDS[...].via_provider_from).

A calendar has no health check: it can be reached when its feed can be read (calendar_feed.py). If
only an older copy is left, that shows here and not on the overview.
"""

import asyncio
import json
import logging
import re
import threading
import time
from typing import Literal

import httpx
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app import __version__
from app.config import APP_NAME
from app.models.source import Source
from app.schemas.sources import AppState
from app.services import calendar_feed, secret_box
from app.services.source_access import ordered
from app.services.source_kinds import KINDS

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 3.0
# An answer is kept this long; an error a shorter time, so a fixed app shows up again soon
CACHE_SECONDS = 60.0
ERROR_CACHE_SECONDS = 15.0
# A health check is a few dozen bytes
MAX_RESPONSE_BYTES = 16 * 1024

Reason = Literal["timeout", "unreachable", "invalid", "unauthorized", "moved", "no_address", "key_unreadable"]


class _Health(BaseModel):
    status: str = Field(max_length=40)
    version: str | None = Field(default=None, max_length=40)


class _Unhealthy(Exception):
    def __init__(self, reason: Reason):
        super().__init__(reason)
        self.reason = reason


# (source, address) → (expires, reachable, version, reason): a new address is asked at once
_cache: dict[tuple[int, str], tuple[float, bool, str | None, Reason | None]] = {}
_lock = threading.Lock()


def forget() -> None:
    with _lock:
        _cache.clear()


# --- Versions -----------------------------------------------------------------------------------

_VERSION = re.compile(r"^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-?(?:rc|beta|alpha)\.?(\d+))?")


def version_key(version: str) -> tuple[int, int, int, int, int] | None:
    """A version as something to compare: 1.2.0 → (1, 2, 0, 1, 0), 0.1.0-rc.2 → (0, 1, 0, 0, 2).
    A release candidate comes before its release. None: not a version this understands."""
    match = _VERSION.match(version.strip())
    if match is None:
        return None
    major, minor, patch, pre = match.groups()
    return (int(major), int(minor), int(patch or 0), 0 if pre is not None else 1, int(pre or 0))


def older(version: str | None, than: str) -> bool:
    """Whether ``version`` is known to be older than ``than``; an unknown one is given the benefit of the doubt."""
    found = version_key(version) if version else None
    needed = version_key(than)
    return found is not None and needed is not None and found < needed


# --- Asking -------------------------------------------------------------------------------------


async def _ask(client: httpx.AsyncClient, url: str) -> str | None:
    """The version the app at ``url`` reports; raises _Unhealthy when it does not answer as a healthy app."""
    headers = {"Accept": "application/json", "User-Agent": f"{APP_NAME}/{__version__}"}
    try:
        async with client.stream("GET", url, headers=headers) as response:
            if response.status_code >= 500:
                raise _Unhealthy("unreachable")
            if response.status_code != 200:
                raise _Unhealthy("invalid")
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_RESPONSE_BYTES:
                    raise _Unhealthy("invalid")
    except httpx.TimeoutException as exc:
        raise _Unhealthy("timeout") from exc
    except httpx.HTTPError as exc:
        raise _Unhealthy("unreachable") from exc
    try:
        health = _Health.model_validate(json.loads(body))
    except (ValueError, ValidationError) as exc:
        raise _Unhealthy("invalid") from exc
    if health.status != "ok":
        raise _Unhealthy("unreachable")
    return health.version


async def _check(client: httpx.AsyncClient, source_id: int, base: str) -> tuple[bool, str | None, Reason | None]:
    try:
        version = await asyncio.wait_for(_ask(client, f"{base}/api/health"), timeout=TIMEOUT_SECONDS + 0.5)
        result: tuple[bool, str | None, Reason | None] = (True, version, None)
    except TimeoutError:
        result = (False, None, "timeout")
    except _Unhealthy as exc:
        result = (False, None, exc.reason)
    except Exception:
        # Never let one app take the page down; the log says which one
        logger.exception("Health check of app %s failed", source_id)
        result = (False, None, "invalid")
    seconds = CACHE_SECONDS if result[0] else ERROR_CACHE_SECONDS
    with _lock:
        _cache[(source_id, base)] = (time.monotonic() + seconds, *result)
    return result


async def version_of(source: Source, transport: httpx.AsyncBaseTransport | None = None) -> tuple[bool, str | None]:
    """Whether an app answers right now, and in which version: asked anew, it may just have been updated."""
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(TIMEOUT_SECONDS), follow_redirects=False, transport=transport
    ) as client:
        reachable, version, _reason = await _check(client, source.id, source.internal_url or source.public_url)
    return reachable, version


async def _check_calendar(client: httpx.AsyncClient, source: Source) -> tuple[bool, str | None, Reason | None]:
    if source.household_key is None:
        return False, None, "no_address"
    address = secret_box.unseal(source.household_key)
    if address is None:
        return False, None, "key_unreadable"
    _calendar, reason = await calendar_feed.load(client, source.id, address)
    return reason is None, None, reason


def _state(source: Source, reachable: bool, version: str | None, reason: Reason | None) -> AppState:
    needed = KINDS[source.kind].via_provider_from
    too_old = reachable and source.pass_login and needed is not None and older(version, needed)
    return AppState(
        id=source.id,
        reachable=reachable,
        version=version,
        reason=reason,
        warning="pass_login_too_old" if too_old else None,
        needs_version=needed if too_old else None,
    )


async def states(db: Session, transport: httpx.AsyncBaseTransport | None = None) -> list[AppState]:
    """One entry per app, in the order of the administration; apps that are switched off included."""
    sources = ordered(db)
    found: dict[int, tuple[bool, str | None, Reason | None]] = {}
    pending: list[tuple[Source, str]] = []
    calendars = [source for source in sources if KINDS[source.kind].feed]
    now = time.monotonic()
    with _lock:
        for key in [key for key, entry in _cache.items() if entry[0] <= now]:
            del _cache[key]
        for source in sources:
            if KINDS[source.kind].feed:
                continue
            base = source.internal_url or source.public_url
            cached = _cache.get((source.id, base))
            if cached is not None:
                found[source.id] = cached[1:]
            else:
                pending.append((source, base))
    if pending or calendars:
        timeout = httpx.Timeout(TIMEOUT_SECONDS)
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport) as client:
            results, feeds = await asyncio.gather(
                asyncio.gather(*(_check(client, source.id, base) for source, base in pending)),
                asyncio.gather(*(_check_calendar(client, source) for source in calendars)),
            )
        for (source, _base), result in zip(pending, results, strict=True):
            found[source.id] = result
        for source, result in zip(calendars, feeds, strict=True):
            found[source.id] = result
    return [_state(source, *found[source.id]) for source in sources]
