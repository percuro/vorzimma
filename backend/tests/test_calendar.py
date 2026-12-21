"""Calendars (ICS): what is on each day, the address as a secret, and a feed that does not answer."""

import logging
import unittest
from datetime import date, datetime
from unittest import mock
from zoneinfo import ZoneInfo

import httpx

from app.api.routers.today import get_transport
from app.main import app
from app.services import calendar_feed
from tests.test_sources import SourceTestCase, code

VIENNA = ZoneInfo("Europe/Vienna")
ADDRESS = "https://cloud.example.org/remote.php/dav/public-calendars/s3cr3tT0ken?export"


def ics(*events: str) -> bytes:
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//EN"]
    for number, event in enumerate(events):
        lines += ["BEGIN:VEVENT", f"UID:{number}@test", "DTSTAMP:20260101T000000Z", *event.split("\n"), "END:VEVENT"]
    return "\r\n".join([*lines, "END:VCALENDAR", ""]).encode()


def on(body: bytes, first: date, last: date | None = None, zone: ZoneInfo = VIENNA) -> list:
    return calendar_feed.events_between(calendar_feed.parse(body), first, last or first, zone)


class AddressTests(unittest.TestCase):
    def test_what_counts_as_an_address(self):
        self.assertEqual(calendar_feed.feed_address(" webcal://example.org/a.ics#x "), "https://example.org/a.ics")
        self.assertEqual(calendar_feed.feed_address(ADDRESS), ADDRESS)
        for wrong in ("ftp://example.org/a.ics", "example.org/a.ics", "https:///a.ics", "https://a b/", "file:///etc"):
            with self.assertRaises(ValueError, msg=wrong):
                calendar_feed.feed_address(wrong)
        self.assertEqual(calendar_feed.host_of("https://sam:pw@example.org:8443/a.ics?key=1"), "example.org")


class EventTests(unittest.TestCase):
    def test_times_stand_on_the_households_clock(self):
        body = ics(
            "SUMMARY:UTC\nDTSTART:20261216T230000Z\nDTEND:20261217T000000Z",
            "SUMMARY:New York\nDTSTART;TZID=America/New_York:20261217T090000\nDURATION:PT1H",
            "SUMMARY:No zone\nDTSTART:20261217T080000\nDURATION:PT30M",
        )
        events = on(body, date(2026, 12, 17))
        self.assertEqual(
            [(e.title, e.starts_at, e.ends_at) for e in events],
            [
                ("UTC", datetime(2026, 12, 17, 0, 0), datetime(2026, 12, 17, 1, 0)),
                ("No zone", datetime(2026, 12, 17, 8, 0), datetime(2026, 12, 17, 8, 30)),
                ("New York", datetime(2026, 12, 17, 15, 0), datetime(2026, 12, 17, 16, 0)),
            ],
        )
        self.assertEqual(on(body, date(2026, 12, 16)), [])

    def test_whole_days_end_the_day_before_dtend(self):
        body = ics(
            "SUMMARY:Ferien\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20270107",
            "SUMMARY:Biomüll\nDTSTART;VALUE=DATE:20261224",
        )
        self.assertEqual([e.title for e in on(body, date(2026, 12, 23))], [])
        self.assertEqual([e.title for e in on(body, date(2026, 12, 24))], ["Biomüll", "Ferien"])
        holidays = on(body, date(2027, 1, 6))
        self.assertEqual(
            [(e.starts_on, e.ends_on, e.starts_at) for e in holidays], [(date(2026, 12, 24), date(2027, 1, 6), None)]
        )
        self.assertEqual(on(body, date(2027, 1, 7)), [])

    def test_until_midnight_is_still_the_day_before(self):
        body = ics("SUMMARY:Fest\nDTSTART:20261216T190000\nDTEND:20261217T000000")
        self.assertEqual(on(body, date(2026, 12, 16))[0].ends_on, date(2026, 12, 16))
        self.assertEqual(on(body, date(2026, 12, 17)), [])

    def test_a_series_with_an_exception_a_moved_date_and_the_change_of_the_clock(self):
        series = (
            "SUMMARY:Chor\nDTSTART;TZID=Europe/Vienna:20261001T190000\nDTEND;TZID=Europe/Vienna:20261001T203000\n"
            "RRULE:FREQ=WEEKLY\nEXDATE;TZID=Europe/Vienna:20261105T190000"
        )
        body = ics(series).replace(
            b"END:VCALENDAR",
            b"BEGIN:VEVENT\r\nUID:0@test\r\nDTSTAMP:20260101T000000Z\r\nSUMMARY:Chor (verlegt)\r\n"
            b"RECURRENCE-ID;TZID=Europe/Vienna:20261112T190000\r\nDTSTART;TZID=Europe/Vienna:20261113T180000\r\n"
            b"DTEND;TZID=Europe/Vienna:20261113T190000\r\nEND:VEVENT\r\nEND:VCALENDAR",
        )
        events = on(body, date(2026, 10, 22), date(2026, 11, 19))
        self.assertEqual(
            [(e.title, e.starts_at) for e in events],
            [
                ("Chor", datetime(2026, 10, 22, 19)),
                ("Chor", datetime(2026, 10, 29, 19)),
                ("Chor (verlegt)", datetime(2026, 11, 13, 18)),
                ("Chor", datetime(2026, 11, 19, 19)),
            ],
        )

    def test_what_is_left_out(self):
        body = ics(
            "SUMMARY:Abgesagt\nSTATUS:CANCELLED\nDTSTART:20261217T080000",
            "SUMMARY:Jede Sekunde\nDTSTART:20200101T000000\nRRULE:FREQ=SECONDLY",
            "SUMMARY:Ohne Beginn",
            "DTSTART:20261217T100000\nDTEND:20261217T110000",
        )
        events = on(body, date(2026, 12, 17))
        # Only a time, as calendars share it that keep the title to themselves
        self.assertEqual([(e.title, e.starts_at) for e in events], [(None, datetime(2026, 12, 17, 10))])

    def test_something_that_is_no_calendar(self):
        for body in (b"", b"<html>Log in</html>", b"BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n", b"\xff\xfe\x00"):
            with self.assertRaises(calendar_feed.FeedError, msg=body) as caught:
                calendar_feed.parse(body)
            self.assertEqual(caught.exception.reason, "invalid")


class Server:
    """The server of a calendar; keeps what was asked."""

    def __init__(self):
        self.body = ics(
            "SUMMARY:Biomüll\nDTSTART;VALUE=DATE:20261124",
            "SUMMARY:Zahnarzt\nLOCATION:Hauptplatz 1\nDTSTART;TZID=Europe/Vienna:20261125T083000\n"
            "DTEND;TZID=Europe/Vienna:20261125T090000",
            "SUMMARY:Später\nDTSTART;VALUE=DATE:20261126",
        )
        self.status = 200
        self.headers: dict[str, str] = {}
        self.down = False
        self.asked: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(str(request.url))
        if self.down:
            raise httpx.ConnectError("refused", request=request)
        return httpx.Response(self.status, content=self.body, headers=self.headers)


class CalendarApiTests(SourceTestCase):
    def setUp(self):
        super().setUp()
        self.server = Server()
        app.dependency_overrides[get_transport] = lambda: httpx.MockTransport(self.server)
        self.zone = mock.patch.dict("os.environ", {"DEFAULT_TIMEZONE": "Europe/Vienna"})
        self.zone.start()
        self.addCleanup(self.zone.stop)
        self.calendar = self.add({"kind": "calendar", "name": "Termine", "address": ADDRESS})

    def source(self, **params) -> dict:
        response = self.sam.get("/v1/today", params=params)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["sources"][0]

    def later(self, seconds: float):
        """As if so much time had passed since the feed was read."""
        for feed in calendar_feed._feeds.values():
            feed.read_at -= seconds
            feed.look_at -= seconds

    def test_the_address_is_a_secret(self):
        self.assertEqual(self.calendar["household_key_hint"], "cloud.example.org")
        self.assertEqual((self.calendar["public_url"], self.calendar["key_holder"]), ("", "household"))
        self.source()
        answers = [
            self.alex.get("/v1/admin/apps").text,
            self.alex.get("/v1/admin/apps/state").text,
            self.alex.get("/v1/admin/security-log").text,
            self.sam.get("/v1/today").text,
            self.dump(),
        ]
        for answer in answers:
            self.assertNotIn("s3cr3tT0ken", answer)
        # Nothing to open and nothing to enter for a person
        self.assertEqual(self.sam.get("/v1/account/keys").json(), [])

    def test_reading_a_feed_does_not_log_its_address(self):
        import app.web  # noqa: F401 (sets the levels as the running instance has them)

        with self.assertLogs(level=logging.INFO) as logs:
            logging.getLogger("app").info("something is logged")
            self.source()
            self.server.down = True
            self.later(3600)
            self.source()
        self.assertNotIn("s3cr3tT0ken", "\n".join(logs.output))

    def test_adding_needs_an_address_and_only_a_calendar_takes_one(self):
        self.assertEqual(self.alex.post("/v1/admin/apps", json={"kind": "calendar", "name": "x"}).status_code, 422)
        wrong = {"kind": "calendar", "name": "x", "address": "ftp://example.org"}
        self.assertEqual(self.alex.post("/v1/admin/apps", json=wrong).status_code, 422)
        # An app still needs where people open it
        self.assertEqual(self.alex.post("/v1/admin/apps", json={"kind": "pomale", "name": "x"}).status_code, 422)

    def test_changing_name_and_address(self):
        path = f"/v1/admin/apps/{self.calendar['id']}"
        # Settings of an app mean nothing here
        changed = self.alex.patch(
            path, json={"name": "Müll", "public_url": "https://a.example.org", "pass_login": True}
        )
        self.assertEqual([changed.json()[field] for field in ("name", "public_url", "pass_login")], ["Müll", "", False])
        self.source()
        moved = self.alex.put(f"{path}/key", json={"key": "webcal://abfall.example.org/tour7.ics"})
        self.assertEqual(moved.json()["household_key_hint"], "abfall.example.org")
        self.source()
        self.assertEqual(self.server.asked, [ADDRESS, "https://abfall.example.org/tour7.ics"])
        wrong = self.alex.put(f"{path}/key", json={"key": "not an address"})
        self.assertEqual(wrong.status_code, 422)
        self.assertEqual(
            code(self.alex.put(f"{path}/key", json={"key": "ftp://example.org"}), 422), "calendar_address_invalid"
        )

    def test_today_and_tomorrow(self):
        source = self.source()
        self.assertEqual((source["status"], source["open_url"], source["calendar"]["events_count"]), ("ok", "", 2))
        self.assertEqual(
            source["calendar"]["events"],
            [
                {
                    "title": "Biomüll",
                    "location": None,
                    "starts_on": "2026-11-24",
                    "ends_on": "2026-11-24",
                    "starts_at": None,
                    "ends_at": None,
                },
                {
                    "title": "Zahnarzt",
                    "location": "Hauptplatz 1",
                    "starts_on": "2026-11-25",
                    "ends_on": "2026-11-25",
                    "starts_at": "2026-11-25T08:30:00",
                    "ends_at": "2026-11-25T09:00:00",
                },
            ],
        )

    def test_the_feed_is_kept_for_everybody_and_read_again_only_when_it_changed(self):
        with mock.patch.object(calendar_feed, "parse", wraps=calendar_feed.parse) as parse:
            self.source()
            self.source()
            self.alex.get("/v1/today")
            self.assertEqual((len(self.server.asked), parse.call_count), (1, 1))
            self.later(16 * 60)
            self.source()
            self.assertEqual((len(self.server.asked), parse.call_count), (2, 1))
            self.server.body = ics("SUMMARY:Neu\nDTSTART;VALUE=DATE:20261124")
            self.later(16 * 60)
            self.assertEqual(self.source()["calendar"]["events"][0]["title"], "Neu")
            self.assertEqual(parse.call_count, 2)

    def test_a_feed_that_does_not_answer_leaves_the_last_copy_for_a_day(self):
        self.source()
        self.server.down = True
        self.later(20 * 60)
        self.assertEqual(self.source()["calendar"]["events_count"], 2)
        # The administration says so
        state = self.alex.get("/v1/admin/apps/state").json()[0]
        self.assertEqual((state["reachable"], state["reason"], state["version"]), (False, "unreachable", None))
        self.later(25 * 3600)
        source = self.source()
        self.assertEqual((source["status"], source["reason"], source["calendar"]), ("error", "unreachable", None))

    def test_why_a_feed_cannot_be_read(self):
        self.server.headers = {"Location": "http://169.254.169.254/"}
        cases = [(302, "moved"), (403, "unauthorized"), (404, "invalid"), (502, "unreachable")]
        for status, reason in cases:
            self.server.status = status
            calendar_feed.forget()
            self.server.asked.clear()
            self.assertEqual(self.source()["reason"], reason)
            # A redirect is never followed
            self.assertEqual(self.server.asked, [ADDRESS])
        self.server.status = 200
        self.server.body = b"x" * (calendar_feed.MAX_FEED_BYTES + 1)
        calendar_feed.forget()
        self.assertEqual(self.source()["reason"], "invalid")

    def test_trying_again_asks_a_feed_that_failed(self):
        self.server.down = True
        self.assertEqual(self.source()["status"], "error")
        self.server.down = False
        self.assertEqual(self.source()["status"], "error")
        self.assertEqual(self.source(refresh="true")["status"], "ok")
        # One that answered is not asked again
        self.source(refresh="true")
        self.assertEqual(len(self.server.asked), 2)

    def test_state_and_a_lost_secrets_key(self):
        state = self.alex.get("/v1/admin/apps/state").json()[0]
        self.assertEqual((state["reachable"], state["reason"]), (True, None))
        other = {"SECRETS_KEY": "b3RoZXItdGVzdC1rZXktb2YtMzItYnl0ZXMtbG9uZyE="}
        with mock.patch.dict("os.environ", other):
            self.assertEqual(self.source()["reason"], "key_unreadable")
            self.assertEqual(self.alex.get("/v1/admin/apps/state").json()[0]["reason"], "key_unreadable")
            self.assertEqual(self.alex.get("/v1/admin/apps").json()[0]["household_key_hint"], "?")
