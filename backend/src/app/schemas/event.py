"""Festival events (with reminders) and sponsorships."""

from __future__ import annotations

from datetime import date, time
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import clean_text

EventKind = Literal["pooja", "procession", "auction", "meeting", "immersion", "cultural", "collection", "other"]
EventStatus = Literal["scheduled", "done", "cancelled"]
SponsorKind = Literal["cash", "in_kind"]
SponsorStatus = Literal["pledged", "fulfilled", "cancelled"]


class _Clean(BaseModel):
    @field_validator("*", mode="before")
    @classmethod
    def _strip(cls, v):
        return clean_text(v) if isinstance(v, str) else v


class EventCreate(_Clean):
    title: str = Field(min_length=2, max_length=120)
    kind: EventKind = "other"
    event_date: date
    start_time: time | None = None
    location: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=500)
    remind_days_before: int = Field(default=1, ge=0, le=60)


class EventUpdate(_Clean):
    title: str | None = Field(default=None, min_length=2, max_length=120)
    kind: EventKind | None = None
    event_date: date | None = None
    start_time: time | None = None
    location: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=500)
    remind_days_before: int | None = Field(default=None, ge=0, le=60)
    status: EventStatus | None = None


class SponsorCreate(_Clean):
    sponsor_name: str = Field(min_length=1, max_length=120)
    sponsor_phone: str | None = Field(default=None, pattern=r"^[0-9+ -]{6,20}$")
    donor_id: str | None = None
    item: str = Field(min_length=2, max_length=120)
    kind: SponsorKind = "in_kind"
    value_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)
    status: SponsorStatus = "pledged"
    notes: str | None = Field(default=None, max_length=500)


class SponsorUpdate(_Clean):
    sponsor_name: str | None = Field(default=None, min_length=1, max_length=120)
    sponsor_phone: str | None = Field(default=None, pattern=r"^[0-9+ -]{6,20}$")
    donor_id: str | None = None
    item: str | None = Field(default=None, min_length=2, max_length=120)
    kind: SponsorKind | None = None
    value_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)
    status: SponsorStatus | None = None
    notes: str | None = Field(default=None, max_length=500)
