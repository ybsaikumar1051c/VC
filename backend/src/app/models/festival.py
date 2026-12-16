from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class Festival(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    name: str
    year: int
    location: str | None = None
    committee_name: str | None = None
    festival_date: date | None = None
    start_date: date
    end_date: date
    currency: str = "INR"
    is_active: bool = False
    created_at: datetime | None = None
