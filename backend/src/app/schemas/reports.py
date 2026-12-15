from __future__ import annotations

from datetime import date
from typing import Any

from pydantic import BaseModel, model_validator


class ReportRange(BaseModel):
    date_from: date | None = None
    date_to: date | None = None

    @model_validator(mode="after")
    def _order(self) -> "ReportRange":
        if self.date_from and self.date_to and self.date_to < self.date_from:
            raise ValueError("'to' date must be on or after 'from' date")
        return self


class SummaryReport(BaseModel):
    balance_sheet: dict[str, Any]
    collections: dict[str, Any]
    expenses: dict[str, Any]
