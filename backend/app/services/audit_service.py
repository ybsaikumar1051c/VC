"""Audit history (written by database triggers, read here)."""

from __future__ import annotations

from typing import Any

from app.core.dependencies import FestivalContext, validate_uuid
from app.database.supabase_client import SupabaseClient
from app.services._query import page_of

AUDITED_TABLES = {
    "festivals", "festival_members", "roles", "donors", "collections", "auctions", "auction_bids",
    "expense_categories", "expenses", "approvals", "transactions", "receipts", "file_attachments",
}


async def list_audit_logs(
    db: SupabaseClient,
    ctx: FestivalContext,
    *,
    table_name: str | None,
    action: str | None,
    record_id: str | None,
    actor_id: str | None,
    page: int,
    page_size: int,
):
    params: dict[str, str] = {"festival_id": f"eq.{ctx.festival_id}", "select": "*", "order": "created_at.desc"}
    if table_name and table_name in AUDITED_TABLES:
        params["table_name"] = f"eq.{table_name}"
    if action in ("INSERT", "UPDATE", "DELETE"):
        params["action"] = f"eq.{action}"
    if record_id:
        params["record_id"] = f"eq.{validate_uuid(record_id)}"
    if actor_id:
        params["actor_id"] = f"eq.{validate_uuid(actor_id)}"
    rows, total = await db.select("audit_logs", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    await _attach_actors(db, ctx, rows)
    return page_of(rows, total, page, page_size)


async def _attach_actors(db: SupabaseClient, ctx: FestivalContext, rows: list[dict[str, Any]]) -> None:
    ids = sorted({r["actor_id"] for r in rows if r.get("actor_id")})
    if not ids:
        return
    users, _ = await db.select("users", ctx.token, {"id": f"in.({','.join(ids)})", "select": "id,full_name,email"})
    by_id = {u["id"]: u for u in users}
    for r in rows:
        r["actor"] = by_id.get(r.get("actor_id"))
