from __future__ import annotations

from pydantic import BaseModel, Field


class ReversalRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class LedgerBalance(BaseModel):
    credits_paise: int
    debits_paise: int
    balance_paise: int
    entry_count: int
