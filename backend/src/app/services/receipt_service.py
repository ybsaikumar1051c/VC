"""Receipts. Issued by the database when money is confirmed; read-only here.

PDF rendering happens in the browser (jsPDF), which keeps the Worker light.
This service returns everything the frontend needs to print a receipt.
"""

from __future__ import annotations

from typing import Any

from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import NotFoundError
from app.database.supabase_client import SupabaseClient
from app.services._query import add_conditions, fuzzy_ids, ids_in, page_of, parse_search, word_groups
from app.utils.currency import format_inr


async def list_receipts(db: SupabaseClient, ctx: FestivalContext, *, search: str | None, page: int, page_size: int):
    params: dict[str, str] = {"festival_id": f"eq.{ctx.festival_id}", "select": "*", "order": "issued_at.desc"}
    s = parse_search(search)
    if s:
        similar = await fuzzy_ids(db, ctx.token, ctx.festival_id, "receipts", s)
        add_conditions(params, word_groups(s, ["donor_name", "receipt_no"], amount_column="amount_paise", extra=ids_in("id", similar)))
    rows, total = await db.select("receipts", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    return page_of(rows, total, page, page_size)


async def get_receipt(db: SupabaseClient, ctx: FestivalContext, receipt_id: str) -> dict[str, Any]:
    validate_uuid(receipt_id)
    receipt = await db.select_one(
        "receipts", ctx.token, {"id": f"eq.{receipt_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "*"}
    )
    if not receipt:
        raise NotFoundError("Receipt not found")
    festival = await db.select_one("festivals", ctx.token, {"id": f"eq.{ctx.festival_id}", "select": "name,year,location"})
    receipt["festival"] = festival
    receipt["amount_display"] = format_inr(receipt["amount_paise"])
    return receipt
