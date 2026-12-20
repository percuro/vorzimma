from datetime import UTC, date, datetime

from fastapi import Depends

from app.config import get_default_timezone_name, get_zone


class Clock:
    """Current time; replaceable in tests via dependency_overrides[get_clock]."""

    def now(self) -> datetime:
        return datetime.now(UTC)

    def today(self) -> date:
        """Today in the instance's time zone (DEFAULT_TIMEZONE), never the server clock's date."""
        return self.now().astimezone(get_zone(get_default_timezone_name())).date()

    def hour(self) -> int:
        """The hour of the day on the instance's clock (DEFAULT_TIMEZONE)."""
        return self.now().astimezone(get_zone(get_default_timezone_name())).hour


class FixedClock(Clock):
    def __init__(self, day: date, hour: int = 12):
        self.day = day
        self.at = hour

    def now(self) -> datetime:
        return datetime(self.day.year, self.day.month, self.day.day, self.at, tzinfo=UTC)

    def today(self) -> date:
        return self.day

    def hour(self) -> int:
        return self.at


def get_clock() -> Clock:
    return Clock()


def get_today(clock: Clock = Depends(get_clock)) -> date:
    """Today in the instance's default time zone."""
    return clock.today()
