from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

PaymentMode = Literal["cash", "upi", "bank_transfer", "cheque"]
CollectionStatus = Literal["pending", "received", "rejected", "reversed"]


class Collection(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    donor_id: str
    amount_paise: int
    payment_mode: PaymentMode
    payment_reference: str | None = None
    status: CollectionStatus
    reference: str
    collected_by: str | None = None
    collected_on: date
    verified_by: str | None = None
    verified_at: datetime | None = None
    rejection_reason: str | None = None
    notes: str | None = None
    created_at: datetime | None = None
