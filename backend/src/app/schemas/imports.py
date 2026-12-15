from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ImportKind = Literal["chandha", "expense"]


class ImportRow(BaseModel):
    """One spreadsheet row as the user typed it (cells as text).

    The frontend only maps columns; amounts, dates, years and payment modes
    are read here so the rules live in one place.
    """

    line: int = Field(ge=1, description="Row number in the sheet, shown back in messages")
    name: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=60)
    area: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=300)
    category: str | None = Field(default=None, max_length=120)
    vendor: str | None = Field(default=None, max_length=200)
    amount: str | float | int | None = None
    year: str | int | float | None = None
    date: str | None = Field(default=None, max_length=40)
    payment_mode: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=500)


class ImportRequest(BaseModel):
    kind: ImportKind
    rows: list[ImportRow] = Field(min_length=1, max_length=2000)
