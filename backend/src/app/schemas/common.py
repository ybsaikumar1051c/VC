from __future__ import annotations

from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, Field, field_validator

from app.utils.currency import validate_paise

T = TypeVar("T")

PaymentMode = Literal["cash", "upi", "bank_transfer", "cheque"]


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class PageParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=1000)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


class AmountMixin(BaseModel):
    amount_paise: int

    @field_validator("amount_paise")
    @classmethod
    def _check_amount(cls, value: int) -> int:
        return validate_paise(value)


class Message(BaseModel):
    message: str
    data: Any | None = None


def clean_text(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None
