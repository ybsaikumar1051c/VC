from typing import Literal

from fastapi import APIRouter, Depends, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.event import EventCreate, EventUpdate, SponsorCreate, SponsorStatus, SponsorUpdate
from app.services import event_service

router = APIRouter(tags=["events"])


@router.get("/events")
async def list_events(
    scope: Literal["upcoming", "past", "all"] = "all",
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    """Festival events. `upcoming` = scheduled from today on, `past` = earlier or done/cancelled."""
    return await event_service.list_events(db, ctx, scope=scope)


@router.post("/events", status_code=status.HTTP_201_CREATED)
async def create_event(payload: EventCreate, ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    return await event_service.create_event(db, ctx, payload)


@router.patch("/events/{event_id}")
async def update_event(
    event_id: str, payload: EventUpdate, ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)), db: SupabaseClient = Depends(get_db)
):
    """Edit an event, or mark it done / cancelled (events are never deleted)."""
    return await event_service.update_event(db, ctx, event_id, payload)


@router.get("/sponsors")
async def list_sponsors(
    status: SponsorStatus | None = None,
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await event_service.list_sponsors(db, ctx, status=status)


@router.post("/sponsors", status_code=201)
async def create_sponsor(payload: SponsorCreate, ctx: FestivalContext = Depends(require(Permission.DONORS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    return await event_service.create_sponsor(db, ctx, payload)


@router.patch("/sponsors/{sponsor_id}")
async def update_sponsor(
    sponsor_id: str, payload: SponsorUpdate, ctx: FestivalContext = Depends(require(Permission.DONORS_MANAGE)), db: SupabaseClient = Depends(get_db)
):
    return await event_service.update_sponsor(db, ctx, sponsor_id, payload)
