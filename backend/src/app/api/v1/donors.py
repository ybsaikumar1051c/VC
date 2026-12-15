from typing import Literal

from fastapi import APIRouter, Depends, Query, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.collection import DonorCreate, DonorUpdate
from app.services import collection_service

router = APIRouter(prefix="/donors", tags=["donors"])


@router.get("")
async def list_donors(
    search: str | None = Query(default=None, max_length=80),
    area: str | None = Query(default=None, max_length=80),
    given: Literal["yes", "no"] | None = None,
    sort: Literal["name", "this_year", "last_year", "recent"] = "name",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=1000),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await collection_service.list_donors(db, ctx, search=search, area=area, given=given, sort=sort, page=page, page_size=page_size)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_donor(payload: DonorCreate, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await collection_service.create_donor(db, ctx, payload)


@router.get("/{donor_id}")
async def get_donor(donor_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await collection_service.get_donor(db, ctx, donor_id)


@router.get("/{donor_id}/history")
async def donor_history(donor_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    """The donor across every year of this festival: Chandha, laddu wins, bids and sponsorships."""
    return await collection_service.donor_history(db, ctx, donor_id)


@router.patch("/{donor_id}")
async def update_donor(
    donor_id: str,
    payload: DonorUpdate,
    ctx: FestivalContext = Depends(require(Permission.DONORS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    return await collection_service.update_donor(db, ctx, donor_id, payload)
