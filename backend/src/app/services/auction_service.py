"""Laddu auctions and bids."""

from __future__ import annotations

from typing import Any

from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import AppError, ConflictError, NotFoundError
from app.database.supabase_client import SupabaseClient
from app.schemas.auction import AuctionCarryForward, AuctionCreate, AuctionPayment, AuctionUpdate, BidCreate
from app.schemas.common import Page
from app.services._query import page_of
from app.utils.dates import today_ist
from app.utils.reference import make_reference

AUCTION_SELECT = "*,winning_bid:auction_bids!auctions_winning_bid_fk(id,bidder_name,bidder_phone,amount_paise,created_at,donor:donors(official_name))"


async def _attach_bid_stats(db: SupabaseClient, ctx: FestivalContext, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    ids = ",".join(r["id"] for r in rows)
    bids, _ = await db.select(
        "auction_bids", ctx.token, {"auction_id": f"in.({ids})", "select": "auction_id,bidder_name,amount_paise"}
    )
    for r in rows:
        mine = [b for b in bids if b["auction_id"] == r["id"]]
        top = max(mine, key=lambda b: b["amount_paise"], default=None)
        r["bid_count"] = len(mine)
        r["highest_bid_paise"] = top["amount_paise"] if top else None
        r["highest_bidder"] = top["bidder_name"] if top else None


async def list_auctions(db: SupabaseClient, ctx: FestivalContext, *, status: str | None, page: int, page_size: int) -> Page[Any]:
    params = {"festival_id": f"eq.{ctx.festival_id}", "select": AUCTION_SELECT, "order": "auction_date.desc,created_at.desc"}
    if status:
        params["status"] = f"eq.{status}"
    rows, total = await db.select("auctions", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    await _attach_bid_stats(db, ctx, rows)
    return page_of(rows, total, page, page_size)


async def list_winners(db: SupabaseClient, ctx: FestivalContext) -> list[dict[str, Any]]:
    rows, _ = await db.select(
        "auctions",
        ctx.token,
        {
            "festival_id": f"eq.{ctx.festival_id}",
            "status": "in.(closed,paid,carried_forward)",
            "carried_from_auction_id": "is.null",
            "select": AUCTION_SELECT,
            "order": "auction_date.desc",
        },
    )
    return rows


async def get_auction(db: SupabaseClient, ctx: FestivalContext, auction_id: str) -> dict[str, Any]:
    validate_uuid(auction_id)
    row = await db.select_one(
        "auctions", ctx.token, {"id": f"eq.{auction_id}", "festival_id": f"eq.{ctx.festival_id}", "select": AUCTION_SELECT}
    )
    if not row:
        raise NotFoundError("Auction not found")
    row["bids"], _ = await db.select(
        "auction_bids",
        ctx.token,
        {"auction_id": f"eq.{auction_id}", "select": "*", "order": "amount_paise.desc"},
    )
    row["bid_count"] = len(row["bids"])
    row["highest_bid_paise"] = row["bids"][0]["amount_paise"] if row["bids"] else None
    row["receipt"] = await db.select_one(
        "receipts", ctx.token, {"source_type": "eq.auction", "source_id": f"eq.{auction_id}", "cancelled_at": "is.null", "select": "*"}
    )
    row["carried_from"] = await _carry_ref(db, ctx, {"id": f"eq.{row['carried_from_auction_id']}"}) if row.get("carried_from_auction_id") else None
    row["carried_to"] = await _carry_ref(db, ctx, {"carried_from_auction_id": f"eq.{auction_id}"})
    return row


async def _carry_ref(db: SupabaseClient, ctx: FestivalContext, where: dict[str, str]) -> dict[str, Any] | None:
    """The other year's end of a carried laddu (it lives in another festival)."""
    a = await db.select_one(
        "auctions",
        ctx.token,
        {**where, "select": "id,status,festival_id,festival:festivals(name,year),winning_bid:auction_bids!auctions_winning_bid_fk(amount_paise)"},
    )
    if not a:
        return None
    f = a.get("festival") or {}
    return {
        "id": a["id"],
        "status": a["status"],
        "festival_id": a["festival_id"],
        "festival_name": f.get("name"),
        "year": f.get("year"),
        "amount_paise": (a.get("winning_bid") or {}).get("amount_paise"),
    }


async def create_auction(db: SupabaseClient, ctx: FestivalContext, payload: AuctionCreate, idempotency_key: str | None) -> dict[str, Any]:
    reference = make_reference("auction", idempotency_key)
    data = {
        "festival_id": ctx.festival_id,
        "item_name": payload.item_name.strip(),
        "description": payload.description,
        "base_price_paise": payload.base_price_paise,
        "auction_date": (payload.auction_date or today_ist()).isoformat(),
        "reference": reference,
        "created_by": ctx.user.id,
    }
    try:
        row = (await db.insert("auctions", ctx.token, data))[0]
    except ConflictError:
        row = await db.select_one("auctions", ctx.token, {"reference": f"eq.{reference}", "select": "id"})
        if not row:
            raise
    return await get_auction(db, ctx, row["id"])


async def place_bid(db: SupabaseClient, ctx: FestivalContext, auction_id: str, payload: BidCreate, idempotency_key: str | None) -> dict[str, Any]:
    validate_uuid(auction_id)
    await get_auction(db, ctx, auction_id)  # 404 if not in this festival
    reference = make_reference("bid", idempotency_key)
    if payload.donor_id:
        # A bid may only be linked to a donor of this festival (it shows on their history).
        validate_uuid(payload.donor_id, "donor id")
        donor = await db.select_one(
            "donors", ctx.token, {"id": f"eq.{payload.donor_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "id"}
        )
        if not donor:
            raise AppError("Donor does not belong to this festival", status_code=422, code="validation_error")
    data = {
        "auction_id": auction_id,
        "bidder_name": payload.bidder_name.strip(),
        "bidder_phone": payload.bidder_phone,
        "donor_id": validate_uuid(payload.donor_id, "donor id") if payload.donor_id else None,
        "amount_paise": payload.amount_paise,
        "reference": reference,
        "created_by": ctx.user.id,
    }
    try:
        await db.insert("auction_bids", ctx.token, data)
    except ConflictError:
        # Same idempotency key -> the bid is already recorded; anything else is a real conflict.
        if not await db.select_one("auction_bids", ctx.token, {"reference": f"eq.{reference}", "select": "id"}):
            raise
    return await get_auction(db, ctx, auction_id)


async def close_auction(db: SupabaseClient, ctx: FestivalContext, auction_id: str) -> dict[str, Any]:
    validate_uuid(auction_id)
    await db.rpc("close_auction", ctx.token, {"p_auction": auction_id})
    return await get_auction(db, ctx, auction_id)


async def cancel_auction(db: SupabaseClient, ctx: FestivalContext, auction_id: str) -> dict[str, Any]:
    validate_uuid(auction_id)
    await db.rpc("cancel_auction", ctx.token, {"p_auction": auction_id})
    return await get_auction(db, ctx, auction_id)


async def record_payment(db: SupabaseClient, ctx: FestivalContext, auction_id: str, payload: AuctionPayment) -> dict[str, Any]:
    validate_uuid(auction_id)
    await db.rpc(
        "record_auction_payment",
        ctx.token,
        {"p_auction": auction_id, "p_payment_mode": payload.payment_mode, "p_payment_reference": payload.payment_reference},
    )
    return await get_auction(db, ctx, auction_id)


async def carry_forward(db: SupabaseClient, ctx: FestivalContext, auction_id: str, payload: AuctionCarryForward) -> dict[str, Any]:
    validate_uuid(auction_id)
    await db.rpc("carry_forward_auction", ctx.token, {"p_auction": auction_id, "p_interest_pct": payload.interest_pct})
    return await get_auction(db, ctx, auction_id)


async def undo_carry_forward(db: SupabaseClient, ctx: FestivalContext, auction_id: str) -> dict[str, Any]:
    validate_uuid(auction_id)
    await db.rpc("undo_carry_forward", ctx.token, {"p_auction": auction_id})
    return await get_auction(db, ctx, auction_id)


async def update_auction(db: SupabaseClient, ctx: FestivalContext, auction_id: str, payload: AuctionUpdate) -> dict[str, Any]:
    validate_uuid(auction_id)
    await db.rpc(
        "update_auction",
        ctx.token,
        {
            "p_auction": auction_id,
            "p_status": payload.status,
            "p_amount_paise": payload.amount_paise,
            "p_payment_mode": payload.payment_mode,
            "p_reason": payload.reason,
        },
    )
    return await get_auction(db, ctx, auction_id)
