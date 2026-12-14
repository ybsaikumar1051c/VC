from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

ExpenseStatus = Literal["pending", "approved", "rejected", "paid", "reversed"]


class ExpenseCategory(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    name: str
    color: str
    budget_paise: int | None = None


class Expense(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    category_id: str
    title: str
    vendor: str | None = None
    description: str | None = None
    amount_paise: int
    expense_date: date
    status: ExpenseStatus
    payment_mode: str | None = None
    payment_reference: str | None = None
    reference: str
    submitted_by: str | None = None
    approved_by: str | None = None
    approved_at: datetime | None = None
    paid_at: datetime | None = None
    rejection_reason: str | None = None
    created_at: datetime | None = None


class Approval(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    expense_id: str
    decision: Literal["approved", "rejected"]
    remarks: str | None = None
    decided_by: str | None = None
    created_at: datetime | None = None
