"""Dashboard and reports. Aggregation runs inside PostgreSQL (see migration 006)."""

from __future__ import annotations

from datetime import date
from typing import Any

from app.core.dependencies import FestivalContext
from app.database.supabase_client import SupabaseClient


def _range_args(ctx: FestivalContext, date_from: date | None, date_to: date | None) -> dict[str, Any]:
    return {
        "p_festival": ctx.festival_id,
        "p_from": date_from.isoformat() if date_from else None,
        "p_to": date_to.isoformat() if date_to else None,
    }


async def dashboard(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    return await db.rpc("dashboard_summary", ctx.token, {"p_festival": ctx.festival_id})


async def collection_report(db: SupabaseClient, ctx: FestivalContext, date_from: date | None, date_to: date | None) -> dict[str, Any]:
    return await db.rpc("collection_report", ctx.token, _range_args(ctx, date_from, date_to))


async def expense_report(db: SupabaseClient, ctx: FestivalContext, date_from: date | None, date_to: date | None) -> dict[str, Any]:
    return await db.rpc("expense_report", ctx.token, _range_args(ctx, date_from, date_to))


async def comparison(db: SupabaseClient, ctx: FestivalContext) -> list[dict[str, Any]]:
    """Year-over-year totals for this festival and up to four previous years."""
    return await db.rpc("festival_comparison", ctx.token, {"p_festival": ctx.festival_id})


async def balance_sheet(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    return await db.rpc("balance_sheet", ctx.token, {"p_festival": ctx.festival_id})


async def summary(db: SupabaseClient, ctx: FestivalContext, date_from: date | None, date_to: date | None) -> dict[str, Any]:
    return {
        "balance_sheet": await balance_sheet(db, ctx),
        "collections": await collection_report(db, ctx, date_from, date_to),
        "expenses": await expense_report(db, ctx, date_from, date_to),
    }
