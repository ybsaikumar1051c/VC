"""Date helpers. The committee works in Indian Standard Time."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30), name="IST")


def now_ist() -> datetime:
    return datetime.now(IST)


def today_ist() -> date:
    return now_ist().date()


def parse_date(value: str | None) -> date | None:
    if not value:
        return None
    return date.fromisoformat(value)


def validate_range(start: date | None, end: date | None) -> None:
    if start and end and end < start:
        raise ValueError("End date must be on or after start date")
