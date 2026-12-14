"""Festival events with reminders, and sponsorships."""

from __future__ import annotations

from typing import Any

from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import NotFoundError
from app.database.supabase_client import SupabaseClient
from app.schemas.event import EventCreate, EventUpdate, SponsorCreate, SponsorUpdate
from app.utils.dates import today_ist

SPONSOR_SELECT = "*,donor:donors(id,full_name,phone,area)"


def _json(data: dict[str, Any]) -> dict[str, Any]:
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in data.items()}


# ---------------------------------------------------------------- events
async def list_events(db: SupabaseClient, ctx: FestivalContext, *, scope: str) -> list[dict[str, Any]]:
    params: dict[str, str] = {"festival_id": f"eq.{ctx.festival_id}", "select": "*"}
    today = today_ist().isoformat()
    if scope == "upcoming":
        params["event_date"] = f"gte.{today}"
        params["status"] = "eq.scheduled"
        params["order"] = "event_date.asc,start_time.asc.nullsfirst"
    elif scope == "past":
        params["or"] = f"(event_date.lt.{today},status.neq.scheduled)"
        params["order"] = "event_date.desc"
    else:
        params["order"] = "event_date.asc,start_time.asc.nullsfirst"
    rows, _ = await db.select("festival_events", ctx.token, params)
    return rows


async def create_event(db: SupabaseClient, ctx: FestivalContext, payload: EventCreate) -> dict[str, Any]:
    data = _json(payload.model_dump()) | {"festival_id": ctx.festival_id, "created_by": ctx.user.id}
    return (await db.insert("festival_events", ctx.token, data))[0]


async def update_event(db: SupabaseClient, ctx: FestivalContext, event_id: str, payload: EventUpdate) -> dict[str, Any]:
    validate_uuid(event_id)
    data = _json(payload.model_dump(exclude_unset=True))
    match = {"id": f"eq.{event_id}", "festival_id": f"eq.{ctx.festival_id}"}
    if not data:
        row = await db.select_one("festival_events", ctx.token, match | {"select": "*"})
    else:
        rows = await db.update("festival_events", ctx.token, match, data)
        row = rows[0] if rows else None
    if not row:
        raise NotFoundError("Event not found")
    return row


# ---------------------------------------------------------------- sponsors
async def list_sponsors(db: SupabaseClient, ctx: FestivalContext, *, status: str | None) -> list[dict[str, Any]]:
    params = {"festival_id": f"eq.{ctx.festival_id}", "select": SPONSOR_SELECT, "order": "value_paise.desc.nullslast,created_at.asc"}
    if status:
        params["status"] = f"eq.{status}"
    rows, _ = await db.select("sponsorships", ctx.token, params)
    return rows


async def _get_sponsor(db: SupabaseClient, ctx: FestivalContext, sponsor_id: str) -> dict[str, Any]:
    row = await db.select_one("sponsorships", ctx.token, {"id": f"eq.{sponsor_id}", "festival_id": f"eq.{ctx.festival_id}", "select": SPONSOR_SELECT})
    if not row:
        raise NotFoundError("Sponsor not found")
    return row


async def create_sponsor(db: SupabaseClient, ctx: FestivalContext, payload: SponsorCreate) -> dict[str, Any]:
    data = payload.model_dump()
    if data.get("donor_id"):
        validate_uuid(data["donor_id"], "donor id")
    data |= {"festival_id": ctx.festival_id, "created_by": ctx.user.id}
    row = (await db.insert("sponsorships", ctx.token, data))[0]
    return await _get_sponsor(db, ctx, row["id"])


async def update_sponsor(db: SupabaseClient, ctx: FestivalContext, sponsor_id: str, payload: SponsorUpdate) -> dict[str, Any]:
    validate_uuid(sponsor_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("donor_id"):
        validate_uuid(data["donor_id"], "donor id")
    if data:
        rows = await db.update("sponsorships", ctx.token, {"id": f"eq.{sponsor_id}", "festival_id": f"eq.{ctx.festival_id}"}, data)
        if not rows:
            raise NotFoundError("Sponsor not found")
    return await _get_sponsor(db, ctx, sponsor_id)
