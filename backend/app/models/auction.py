from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

AuctionStatus = Literal["open", "closed", "paid", "cancelled", "reversed"]


class AuctionBid(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    auction_id: str
    donor_id: str | None = None
    bidder_name: str
    bidder_phone: str | None = None
    amount_paise: int
    reference: str
    created_at: datetime | None = None


class Auction(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    item_name: str
    description: str | None = None
    base_price_paise: int = 0
    auction_date: date
    status: AuctionStatus
    winning_bid_id: str | None = None
    payment_mode: str | None = None
    paid_at: datetime | None = None
    reference: str
    created_at: datetime | None = None
