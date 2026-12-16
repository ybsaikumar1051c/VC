"""Auth, profile, committee membership and festival settings schemas."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.permissions import ALL_PERMISSIONS, WILDCARD
from app.models.festival import Festival
from app.models.user import UserProfile


class Membership(BaseModel):
    festival: Festival
    role_code: str
    role_name: str
    permissions: list[str]


class MeResponse(BaseModel):
    user: UserProfile
    memberships: list[Membership]
    active_festival_id: str | None = None


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, pattern=r"^[0-9+ -]{6,20}$")
    avatar_url: str | None = None


RoleCode = Literal["admin", "treasurer", "member"]


class MemberInvite(BaseModel):
    # Plain check instead of EmailStr: email-validator pulls in dnspython,
    # which is too big for the Cloudflare Worker bundle.
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    full_name: str = Field(min_length=1, max_length=120)
    role_code: RoleCode = "member"

    @field_validator("email")
    @classmethod
    def _lower(cls, value: str) -> str:
        return value.strip().lower()


class MemberUpdate(BaseModel):
    role_code: RoleCode | None = None
    is_active: bool | None = None


class RolePermissionsUpdate(BaseModel):
    permissions: list[str]

    @field_validator("permissions")
    @classmethod
    def _known(cls, value: list[str]) -> list[str]:
        unknown = [p for p in value if p not in ALL_PERMISSIONS and p != WILDCARD]
        if unknown:
            raise ValueError(f"Unknown permissions: {', '.join(unknown)}")
        return sorted(set(value))


class FestivalCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    committee_name: str | None = Field(default=None, max_length=120)
    year: int = Field(ge=2000, le=2100)
    location: str | None = Field(default=None, max_length=200)
    festival_date: date | None = None
    start_date: date
    end_date: date
    opening_balance_paise: int = Field(default=0, ge=0, le=100_000_000_000)
    make_active: bool = True

    @model_validator(mode="after")
    def _period(self) -> "FestivalCreate":
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date")
        return self


class FestivalNext(BaseModel):
    """Start next year's festival from an existing one (the current festival)."""

    name: str = Field(min_length=2, max_length=120)
    committee_name: str | None = Field(default=None, max_length=120)
    year: int = Field(ge=2000, le=2100)
    location: str | None = Field(default=None, max_length=200)
    festival_date: date | None = None
    start_date: date
    end_date: date
    carry_balance: bool = True
    copy_donors: bool = True
    copy_members: bool = True
    copy_categories: bool = True
    copy_events: bool = True
    copy_sponsors: bool = True
    make_active: bool = True

    @model_validator(mode="after")
    def _period(self) -> "FestivalNext":
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date")
        return self


class FestivalPrevious(BaseModel):
    """Add an earlier year before the current festival (to enter old records)."""

    name: str = Field(min_length=2, max_length=120)
    committee_name: str | None = Field(default=None, max_length=120)
    year: int = Field(ge=2000, le=2100)
    location: str | None = Field(default=None, max_length=200)
    festival_date: date | None = None
    start_date: date
    end_date: date
    copy_donors: bool = True

    @model_validator(mode="after")
    def _period(self) -> "FestivalPrevious":
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date")
        return self


class OpeningBalanceUpdate(BaseModel):
    amount_paise: int = Field(ge=0, le=100_000_000_000)


class FestivalLink(BaseModel):
    previous_festival_id: str


MESSAGE_KEYS = {"thank_you", "pending", "festival", "auction", "auction_won", "event", "custom", "signature", "upi_id"}


class FestivalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    committee_name: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=200)
    festival_date: date | None = None
    start_date: date | None = None
    end_date: date | None = None
    # WhatsApp texts (see MESSAGE_KEYS); missing keys use the app defaults.
    message_templates: dict[str, str] | None = None

    @field_validator("message_templates")
    @classmethod
    def _templates(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        if value is None:
            return None
        unknown = set(value) - MESSAGE_KEYS
        if unknown:
            raise ValueError(f"Unknown message template: {', '.join(sorted(unknown))}")
        cleaned = {}
        for key, text in value.items():
            text = text.replace("\r\n", "\n").strip()
            if len(text) > 1500:
                raise ValueError(f"Message '{key}' is too long (1500 letters at most)")
            if text:
                cleaned[key] = text
        return cleaned

    @model_validator(mode="after")
    def _period(self) -> "FestivalUpdate":
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date")
        return self
