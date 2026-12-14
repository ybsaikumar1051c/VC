from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import AmountMixin, PaymentMode


class ExpenseCreate(AmountMixin):
    category_id: str
    title: str = Field(min_length=2, max_length=160)
    vendor: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    expense_date: date | None = None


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


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    color: str = Field(default="#f97316", pattern=r"^#[0-9a-fA-F]{6}$")
    budget_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=60)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    budget_paise: int | None = Field(default=None, ge=0, le=100_000_000_000)
