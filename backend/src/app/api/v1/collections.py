from typing import Literal

from fastapi import APIRouter, Depends, Header, Query, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.collection import CollectionBulkStatus, CollectionCreate, CollectionReject, CollectionUpdate
from app.services import collection_service, receipt_service

router = APIRouter(prefix="/collections", tags=["collections"])


@router.get("")
async def list_collections(
    status_: Literal["pending", "received", "rejected", "reversed", "cancelled"] | None = Query(default=None, alias="status"),
    payment_mode: Literal["cash", "upi", "bank_transfer", "cheque"] | None = None,
    search: str | None = Query(default=None, max_length=80),
    donor_id: str | None = None,
    date_from: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=1000),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await collection_service.list_collections(
        db, ctx, status=status_, payment_mode=payment_mode, search=search, donor_id=donor_id,
        date_from=date_from, date_to=date_to, page=page, page_size=page_size,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_collection(
    payload: CollectionCreate,
    idempotency_key: str | None = Header(default=None, max_length=100),
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Record a Chandha collection. Send an Idempotency-Key header to make retries safe."""
    return await collection_service.create_collection(db, ctx, payload, idempotency_key)


@router.get("/receipts")
async def list_receipts(
    search: str | None = Query(default=None, max_length=80),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=1000),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await receipt_service.list_receipts(db, ctx, search=search, page=page, page_size=page_size)


@router.get("/receipts/{receipt_id}")
async def get_receipt(receipt_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await receipt_service.get_receipt(db, ctx, receipt_id)


@router.get("/{collection_id}")
async def get_collection(collection_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await collection_service.get_collection(db, ctx, collection_id)


@router.post("/bulk-status")
async def bulk_status(
    payload: CollectionBulkStatus,
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Change the status of many Chandha entries at once. Returns which were done and which failed (and why)."""
    return await collection_service.bulk_status(db, ctx, payload)


@router.patch("/{collection_id}")
async def update_collection(
    collection_id: str,
    payload: CollectionUpdate,
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Change a Chandha's status (received = Collected, pending, cancelled) or correct its amount."""
    return await collection_service.update_collection(db, ctx, collection_id, payload)


@router.post("/{collection_id}/verify")
async def verify_collection(
    collection_id: str,
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_VERIFY)),
    db: SupabaseClient = Depends(get_db),
):
    """Confirm the money was received: posts one ledger credit and issues a receipt."""
    return await collection_service.verify_collection(db, ctx, collection_id)


@router.post("/{collection_id}/reject")
async def reject_collection(
    collection_id: str,
    payload: CollectionReject,
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_VERIFY)),
    db: SupabaseClient = Depends(get_db),
):
    return await collection_service.reject_collection(db, ctx, collection_id, payload.reason)
