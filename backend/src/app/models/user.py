from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class UserProfile(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    email: str | None = None
    full_name: str = ""
    phone: str | None = None
    avatar_url: str | None = None
    created_at: datetime | None = None


class Role(BaseModel):
    model_config = ConfigDict(extra="allow")

    code: str
    name: str
    description: str | None = None
    permissions: list[str] = []
    is_system: bool = True


class FestivalMember(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    user_id: str
    role_code: str
    is_active: bool = True
    created_at: datetime | None = None
    user: UserProfile | None = None
