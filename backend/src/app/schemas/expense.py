from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import AmountMixin, PaymentMode, clean_text
from app.utils.dates import today_ist


class ExpenseCreate(AmountMixin):
    category_id: str
    title: str = Field(min_length=2, max_length=160)
    vendor: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    expense_date: date | None = None


class ExpenseUpdate(BaseModel):
    """Only the fields sent are changed. Send vendor/description as "" to clear them."""

    category_id: str | None = None
    title: str | None = Field(default=None, min_length=2, max_length=160)
    vendor: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    amount_paise: int | None = Field(default=None, gt=0, le=100_000_000_000, strict=True)
    expense_date: date | None = None

    @field_validator("title", "vendor", "description", mode="before")
    @classmethod
    def _strip(cls, v):
        return clean_text(v) if isinstance(v, str) else v

    @model_validator(mode="after")
    def _check(self) -> "ExpenseUpdate":
        if not self.model_fields_set:
            raise ValueError("Nothing to change")
        if self.expense_date and self.expense_date > today_ist():
            raise ValueError("Bill date cannot be in the future")
        return self


class ExpenseReason(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


class ExpenseReverse(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class ExpenseDecision(BaseModel):
    decision: Literal["approved", "rejected"]
    remarks: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _reason(self) -> "ExpenseDecision":
        if self.decision == "rejected" and not (self.remarks or "").strip():
            raise ValueError("A reason is required to reject an expense")
        return self


class ExpensePayment(BaseModel):
    payment_mode: PaymentMode
    payment_reference: str | None = Field(default=None, max_length=80)
    # The day the money actually left (migration 028); the ledger entry is dated that day.
    paid_on: date | None = None

    @field_validator("paid_on")
    @classmethod
    def _not_future(cls, v: date | None) -> date | None:
        if v is not None and v > today_ist():
            raise ValueError("The paid-on date cannot be in the future")
        return v



class ExpenseBulk(BaseModel):
    """One status change for many bills (Expenses → select → Change status)."""

    ids: list[str] = Field(min_length=1, max_length=200)
    action: Literal["approve", "reject", "pending", "pay", "reverse"]
    reason: str | None = Field(default=None, max_length=300)
    payment_mode: PaymentMode | None = None
    payment_reference: str | None = Field(default=None, max_length=80)
    # pay: the day for every bill, or each bill's own date (never in the future) with own_date.
    paid_on: date | None = None
    own_date: bool = False

    @field_validator("paid_on")
    @classmethod
    def _not_future(cls, v: date | None) -> date | None:
        if v is not None and v > today_ist():
            raise ValueError("The paid-on date cannot be in the future")
        return v

    @model_validator(mode="after")
    def _needs(self) -> "ExpenseBulk":
        if len(set(self.ids)) != len(self.ids):
            raise ValueError("The same bill is listed twice")
        if self.action == "reject" and not (self.reason or "").strip():
            raise ValueError("A reason is required to reject bills")
        if self.action == "reverse" and len((self.reason or "").strip()) < 3:
            raise ValueError("A reason is required to reverse payments")
        if self.action == "pay" and self.payment_mode is None:
            raise ValueError("Choose how the bills were paid")
        return self


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    color: str = Field(default="#f97316", pattern=r"^#[0-9a-fA-F]{6}$")
    budget_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=60)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    budget_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)
