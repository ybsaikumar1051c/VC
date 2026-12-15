from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.transaction import ReversalRequest
from app.services import ledger_service

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("")
async def list_transactions(
    direction: Literal["credit", "debit"] | None = None,
    source_type: Literal["collection", "auction", "expense", "reversal", "opening"] | None = None,
    search: str | None = Query(default=None, max_length=80),
    date_from: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=1000),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await ledger_service.list_transactions(
        db, ctx, direction=direction, source_type=source_type, search=search,
        date_from=date_from, date_to=date_to, page=page, page_size=page_size,
    )


@router.get("/balance")
async def balance(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    """Available balance = credits - debits, computed from the ledger."""
    return await ledger_service.get_balance(db, ctx)


@router.get("/{transaction_id}")
async def get_transaction(transaction_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await ledger_service.get_transaction(db, ctx, transaction_id)


@router.post("/{transaction_id}/reverse")
async def reverse_transaction(
    transaction_id: str,
    payload: ReversalRequest,
    ctx: FestivalContext = Depends(require(Permission.TRANSACTIONS_REVERSE)),
    db: SupabaseClient = Depends(get_db),
):
    """Correct a confirmed entry by posting an equal and opposite entry."""
    return await ledger_service.reverse_transaction(db, ctx, transaction_id, payload.reason)
