"""A calendar as an address (ICS, RFC 5545): the refuse collection, school holidays, a shared
calendar of the household. Read only, like the apps.

The address is often all it takes to read the calendar, so it is a secret like an app's key: stored
encrypted, never sent to a browser, and never in the log (web.py keeps httpx from logging addresses).

A feed changes rarely and is large next to an app's day. It is fetched at most every quarter of an
hour, read again only when its text changed, and if it cannot be fetched the last good copy is used
for up to a day. Repeating events are expanded only for the days asked for.
"""

import asyncio
import hashlib
import logging
import threading
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal
from urllib.parse import urlsplit, urlunsplit
from zoneinfo import ZoneInfo

import httpx
import icalendar
import recurring_ical_events

from app import __version__
from app.config import APP_NAME
from app.schemas.calendar import EventItem

logger = logging.getLogger(__name__)

# Public servers answer slower than an app in the same network; the first look at a feed waits for it
TIMEOUT_SECONDS = 6.0
FRESH_SECONDS = 15 * 60.0
# A failed look is not repeated at once
RETRY_SECONDS = 60.0
# How long the last good copy stands in for a feed that does not answer
STALE_SECONDS = 24 * 3600.0
MAX_FEED_BYTES = 3 * 1024 * 1024
# More than anyone puts into six weeks; a broken feed must not fill the page
MAX_EVENTS = 1000
MAX_ADDRESS = 2000

FeedReason = Literal["timeout", "unauthorized", "unreachable", "invalid", "moved"]


class FeedError(Exception):
    def __init__(self, reason: FeedReason):
        super().__init__(reason)
        self.reason: FeedReason = reason


def feed_address(value: str) -> str:
    """The address as it is fetched: http(s), webcal:// becomes https://. Raises ValueError."""
    value = value.strip()
    if len(value) > MAX_ADDRESS or any(char.isspace() or not char.isprintable() for char in value):
        raise ValueError("must be the address of the calendar, without spaces")
    parts = urlsplit(value)
    scheme = {"webcal": "https", "webcals": "https"}.get(parts.scheme.lower(), parts.scheme.lower())
    if scheme not in {"http", "https"} or not parts.hostname:
        raise ValueError("must start with https://, http:// or webcal:// and name a host")
    try:
        parts.port  # noqa: B018 (raises for a port that is not a number)
    except ValueError as exc:
        raise ValueError("has an invalid port") from exc
    return urlunsplit((scheme, parts.netloc, parts.path, parts.query, ""))


def host_of(address: str) -> str:
    """What the administration may show of the address: only where it is."""
    return urlsplit(address).hostname or ""


# --- Reading a feed ----------------------------------------------------------------------------


@dataclass
class _Feed:
    # When the feed was last read successfully, and when to look again (monotonic)
    read_at: float
    look_at: float
    digest: bytes
    calendar: icalendar.Calendar | None
    # Why the last look failed; None: it did not
    reason: FeedReason | None


# (source, address) → what was read. A new address is a new entry
_feeds: dict[tuple[int, str], _Feed] = {}
_lock = threading.Lock()


def forget(source_id: int | None = None) -> None:
    with _lock:
        for key in [key for key in _feeds if source_id is None or key[0] == source_id]:
            del _feeds[key]


async def _fetch(client: httpx.AsyncClient, address: str) -> bytes:
    headers = {"Accept": "text/calendar, */*;q=0.1", "User-Agent": f"{APP_NAME}/{__version__}"}
    try:
        async with client.stream("GET", address, headers=headers) as response:
            if response.is_redirect:
                raise FeedError("moved")
            if response.status_code in (401, 403):
                raise FeedError("unauthorized")
            if response.status_code >= 500:
                raise FeedError("unreachable")
            if response.status_code != 200:
                raise FeedError("invalid")
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_FEED_BYTES:
                    raise FeedError("invalid")
    except httpx.TimeoutException as exc:
        raise FeedError("timeout") from exc
    except (httpx.HTTPError, httpx.InvalidURL) as exc:
        raise FeedError("unreachable") from exc
    return bytes(body)


# Rules that repeat within a day: no household calendar has them, and expanding one can take forever
_TOO_OFTEN = {"SECONDLY", "MINUTELY", "HOURLY"}


def parse(body: bytes) -> icalendar.Calendar:
    """The calendar in a feed, without what could not be shown or would take too long to work out."""
    try:
        calendar = icalendar.Calendar.from_ical(body)
    except Exception as exc:  # the library raises whatever a broken text leads it to
        raise FeedError("invalid") from exc
    if not isinstance(calendar, icalendar.Calendar):
        raise FeedError("invalid")
    kept = []
    for component in calendar.subcomponents:
        if component.name == "VEVENT":
            rules = component.get("RRULE")
            rules = rules if isinstance(rules, list) else [rules] if rules is not None else []
            often = {str(freq).upper() for rule in rules for freq in rule.get("FREQ", [])}
            if "DTSTART" not in component or often & _TOO_OFTEN:
                continue
        elif component.name != "VTIMEZONE":
            # To-dos, journals, alarms: not events
            continue
        kept.append(component)
    calendar.subcomponents = kept
    return calendar


async def load(
    client: httpx.AsyncClient, source_id: int, address: str, *, refresh: bool = False
) -> tuple[icalendar.Calendar | None, FeedReason | None]:
    """The calendar and why the last look failed. Both: the feed does not answer now, and this is the
    last good copy. `refresh`: look again now if the last look failed."""
    key = (source_id, address)
    now = time.monotonic()
    with _lock:
        known = _feeds.get(key)
    if known is not None and now < known.look_at and not (refresh and known.reason is not None):
        return known.calendar, known.reason
    try:
        body = await asyncio.wait_for(_fetch(client, address), TIMEOUT_SECONDS)
        digest = hashlib.sha256(body).digest()
        if known is not None and known.calendar is not None and known.digest == digest:
            calendar = known.calendar
        else:
            # A large feed takes a second to read: not in the loop that answers everybody
            calendar = await asyncio.to_thread(parse, body)
        feed = _Feed(read_at=now, look_at=now + FRESH_SECONDS, digest=digest, calendar=calendar, reason=None)
    except (TimeoutError, FeedError) as exc:
        reason: FeedReason = exc.reason if isinstance(exc, FeedError) else "timeout"
        usable = known is not None and known.calendar is not None and now - known.read_at < STALE_SECONDS
        feed = _Feed(
            read_at=known.read_at if usable else 0.0,
            look_at=now + RETRY_SECONDS,
            digest=known.digest if usable else b"",
            calendar=known.calendar if usable else None,
            reason=reason,
        )
    with _lock:
        _feeds[key] = feed
    return feed.calendar, feed.reason


# --- The events of some days -------------------------------------------------------------------


def _text(value: object, length: int) -> str | None:
    text = " ".join(str(value).split()) if value is not None else ""
    return text[:length] or None


def _event(component: icalendar.Event, zone: ZoneInfo) -> EventItem | None:
    start = component.decoded("DTSTART")
    end = component.end
    title = _text(component.get("SUMMARY"), 300)
    location = _text(component.get("LOCATION"), 200)
    if not isinstance(start, datetime):
        # A whole day or several; the end is the day after the last one
        last = max(start, (end.date() if isinstance(end, datetime) else end) - timedelta(days=1))
        return EventItem(title=title, location=location, starts_on=start, ends_on=last)

    def local(moment: datetime) -> datetime:
        # A time without a zone means "wherever you are": here, the household's clock
        return moment.astimezone(zone).replace(tzinfo=None) if moment.tzinfo is not None else moment

    begins = local(start)
    ends = max(begins, local(end) if isinstance(end, datetime) else begins)
    # Until midnight is still the day before
    last_moment = ends - timedelta(microseconds=1) if ends > begins else ends
    return EventItem(
        title=title,
        location=location,
        starts_on=begins.date(),
        ends_on=last_moment.date(),
        starts_at=begins,
        ends_at=ends,
    )


def events_between(calendar: icalendar.Calendar, first: date, last: date, zone: ZoneInfo) -> list[EventItem]:
    """What is on from `first` to `last` (both included) on the household's clock, in order: on each
    day the whole-day events first."""
    # A day wider on both sides: the library compares each event in the event's own zone
    query = recurring_ical_events.of(calendar, skip_bad_series=True)
    events: list[EventItem] = []
    for component in query.between(first - timedelta(days=1), last + timedelta(days=2)):
        if str(component.get("STATUS", "")).upper() == "CANCELLED":
            continue
        try:
            event = _event(component, zone)
        except (ValueError, TypeError, AttributeError, KeyError, OverflowError):
            # One event that makes no sense never hides the others
            continue
        if event is not None and event.starts_on <= last and event.ends_on >= first:
            events.append(event)
    events.sort(key=lambda e: (e.starts_on, e.starts_at is not None, e.starts_at or datetime.min, e.title or ""))
    return events[:MAX_EVENTS]


async def read(
    client: httpx.AsyncClient,
    source_id: int,
    address: str,
    first: date,
    last: date,
    zone: ZoneInfo,
    *,
    refresh: bool = False,
) -> list[EventItem]:
    """The events of some days; raises FeedError when there is not even an older copy."""
    calendar, reason = await load(client, source_id, address, refresh=refresh)
    if calendar is None:
        raise FeedError(reason or "invalid")
    try:
        return await asyncio.to_thread(events_between, calendar, first, last, zone)
    except Exception as exc:
        # Never the address, and not what the calendar says either
        logger.warning("Calendar %s could not be worked out: %s", source_id, type(exc).__name__)
        raise FeedError("invalid") from None
