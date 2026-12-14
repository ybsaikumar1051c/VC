"""Auth, profile, committee membership and festival settings schemas."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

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
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    role_code: RoleCode = "member"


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


class FestivalLink(BaseModel):
    previous_festival_id: str


class FestivalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    location: str | None = Field(default=None, max_length=200)
    festival_date: date | None = None
    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode="after")
    def _period(self) -> "FestivalUpdate":
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date")
        return self
