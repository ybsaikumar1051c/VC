from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class Donor(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    full_name: str
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    area: str | None = None
    notes: str | None = None
    created_at: datetime | None = None
