from typing import Literal

from fastapi import APIRouter, Depends, Header, Query, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.auction import AuctionCarryForward, AuctionCreate, AuctionPayment, AuctionUpdate, BidCreate
from app.services import auction_service

router = APIRouter(prefix="/auctions", tags=["auctions"])


@router.get("")
async def list_auctions(
    status_: Literal["open", "closed", "paid", "cancelled", "reversed", "carried_forward"] | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=1000),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await auction_service.list_auctions(db, ctx, status=status_, page=page, page_size=page_size)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_auction(
    payload: AuctionCreate,
    idempotency_key: str | None = Header(default=None, max_length=100),
    ctx: FestivalContext = Depends(require(Permission.AUCTIONS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    return await auction_service.create_auction(db, ctx, payload, idempotency_key)


@router.get("/winners")
async def winners(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await auction_service.list_winners(db, ctx)


@router.get("/{auction_id}")
async def get_auction(auction_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await auction_service.get_auction(db, ctx, auction_id)


@router.patch("/{auction_id}")
async def update_auction(
    auction_id: str,
    payload: AuctionUpdate,
    ctx: FestivalContext = Depends(require(Permission.AUCTIONS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Change status or correct the winning amount. Money changes reverse and re-post ledger entries."""
    return await auction_service.update_auction(db, ctx, auction_id, payload)


@router.post("/{auction_id}/bids", status_code=status.HTTP_201_CREATED)
async def place_bid(
    auction_id: str,
    payload: BidCreate,
    idempotency_key: str | None = Header(default=None, max_length=100),
    ctx: FestivalContext = Depends(require(Permission.AUCTIONS_BID)),
    db: SupabaseClient = Depends(get_db),
):
    """Record a bid. It must beat the current highest bid (enforced in the database)."""
    return await auction_service.place_bid(db, ctx, auction_id, payload, idempotency_key)


@router.post("/{auction_id}/close")
async def close_auction(auction_id: str, ctx: FestivalContext = Depends(require(Permission.AUCTIONS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    return await auction_service.close_auction(db, ctx, auction_id)


@router.post("/{auction_id}/cancel")
async def cancel_auction(auction_id: str, ctx: FestivalContext = Depends(require(Permission.AUCTIONS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    return await auction_service.cancel_auction(db, ctx, auction_id)


@router.post("/{auction_id}/payment")
async def record_payment(
    auction_id: str,
    payload: AuctionPayment,
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_VERIFY)),
    db: SupabaseClient = Depends(get_db),
):
    """Winner has paid: posts one ledger credit and issues a receipt."""
    return await auction_service.record_payment(db, ctx, auction_id, payload)


@router.post("/{auction_id}/carry-forward")
async def carry_forward(
    auction_id: str,
    payload: AuctionCarryForward,
    ctx: FestivalContext = Depends(require(Permission.AUCTIONS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Winner pays next year: the laddu moves to next year's festival as bid + interest, unpaid."""
    return await auction_service.carry_forward(db, ctx, auction_id, payload)


@router.post("/{auction_id}/carry-forward/undo")
async def undo_carry_forward(auction_id: str, ctx: FestivalContext = Depends(require(Permission.AUCTIONS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    """Undo a carry forward while next year's laddu is still unpaid."""
    return await auction_service.undo_carry_forward(db, ctx, auction_id)
