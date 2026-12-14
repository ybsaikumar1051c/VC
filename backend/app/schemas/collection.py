from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import AmountMixin, PaymentMode, clean_text


class DonorCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    phone: str | None = Field(default=None, pattern=r"^[0-9+ -]{6,20}$")
    email: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=300)
    area: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=500)

    @field_validator("full_name", "address", "area", "notes", "email", "phone", mode="before")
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
    verify_now: bool = False  # treasurer recording cash in hand can verify immediately

    @field_validator("payment_reference", "notes", mode="before")
    @classmethod
    def _strip(cls, v):
        return clean_text(v) if isinstance(v, str) else v


class CollectionReject(BaseModel):
    reason: str = Field(min_length=3, max_length=300)
