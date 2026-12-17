from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import AmountMixin, PaymentMode, clean_text


class DonorCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    phone: str | None = Field(default=None, pattern=r"^[0-9+ -]{6,20}$")
    email: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=300)
    area: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=500)
    # Full name with surname, for receipts and WhatsApp messages (migration 031). Empty: use full_name.
    official_name: str | None = Field(default=None, max_length=150)

    @field_validator("full_name", "official_name", "address", "area", "notes", "email", "phone", mode="before")
    @classmethod
    def _strip(cls, v):
        return clean_text(v) if isinstance(v, str) else v


class DonorUpdate(DonorCreate):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)  # type: ignore[assignment]


class CollectionCreate(AmountMixin):
    donor_id: str | None = None
    # Create the donor inline when donor_id is not given (quick entry at the door)
    new_donor: DonorCreate | None = None
    payment_mode: PaymentMode = "cash"
    payment_reference: str | None = Field(default=None, max_length=80)
    collected_on: date | None = None
    notes: str | None = Field(default=None, max_length=500)
    verify_now: bool = False  # True = the money is in hand: save it as Collected

    @field_validator("payment_reference", "notes", mode="before")
    @classmethod
    def _strip(cls, v):
        return clean_text(v) if isinstance(v, str) else v


class CollectionUpdate(BaseModel):
    """Change a Chandha's status and/or amount. 'received' is shown as Collected."""

    status: Literal["received", "pending", "cancelled"] | None = None
    amount_paise: int | None = Field(default=None, gt=0, le=100_000_000_000, strict=True)
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("reason", mode="before")
    @classmethod
    def _strip(cls, v):
        return clean_text(v) if isinstance(v, str) else v

    @model_validator(mode="after")
    def _something(self):
        if self.status is None and self.amount_paise is None:
            raise ValueError("Send a status or an amount to change")
        return self


class CollectionReject(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class CollectionBulkStatus(BaseModel):
    """One status change for many Chandha entries."""

    ids: list[str] = Field(min_length=1, max_length=200)
    status: Literal["received", "pending", "cancelled"]
    reason: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _unique(self):
        if len(set(self.ids)) != len(self.ids):
            raise ValueError("The same entry is listed twice")
        return self
