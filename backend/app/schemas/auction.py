from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field

from app.schemas.common import AmountMixin, PaymentMode


class AuctionCreate(BaseModel):
    item_name: str = Field(default="Ganesh Laddu", min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    base_price_paise: int = Field(default=0, ge=0, le=100_000_000_000)
    auction_date: date | None = None


class BidCreate(AmountMixin):
    bidder_name: str = Field(min_length=1, max_length=120)
    bidder_phone: str | None = Field(default=None, pattern=r"^[0-9+ -]{6,20}$")
    donor_id: str | None = None


class AuctionCarryForward(BaseModel):
    interest_pct: float = Field(ge=0, le=100)


class AuctionPayment(BaseModel):
    payment_mode: PaymentMode
    payment_reference: str | None = Field(default=None, max_length=80)
