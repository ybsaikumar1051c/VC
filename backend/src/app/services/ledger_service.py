"""The unified financial ledger (read, balance, reversal).

Ledger entries are created only by database functions (verify_collection,
record_auction_payment, pay_expense, reverse_transaction, create_festival).
This service never inserts into ``transactions`` directly.
"""

from __future__ import annotations

from typing import Any, Iterable

from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import NotFoundError
from app.database.supabase_client import SupabaseClient
from app.schemas.common import Page
from app.services._query import add_conditions, fuzzy_ids, ids_in, page_of, parse_search, word_groups

TX_SELECT = "*,creator:users!transactions_created_by_fkey(id,full_name)"


def compute_balance(entries: Iterable[dict[str, Any]]) -> dict[str, int]:
    """Pure balance calculation: credits - debits. Used by tests and as a cross-check."""
    credits = debits = count = 0
    for e in entries:
        amount = int(e["amount_paise"])
        if amount <= 0:
            raise ValueError("Ledger amounts must be positive")
        if e["direction"] == "credit":
            credits += amount
        elif e["direction"] == "debit":
            debits += amount
        else:
            raise ValueError(f"Unknown direction {e['direction']!r}")
        count += 1
    return {"credits_paise": credits, "debits_paise": debits, "balance_paise": credits - debits, "entry_count": count}


def reversal_of(entry: dict[str, Any]) -> dict[str, Any]:
    """Shape of the entry that reverses ``entry`` (mirrors reverse_transaction())."""
    return {
        "direction": "debit" if entry["direction"] == "credit" else "credit",
        "amount_paise": entry["amount_paise"],
        "source_type": "reversal",
        "source_id": entry.get("source_id"),
        "reference": f"REV:{entry['id']}",
        "reversal_of": entry["id"],
    }


async def get_balance(db: SupabaseClient, ctx: FestivalContext) -> dict[str, int]:
    row = await db.select_one("festival_balances", ctx.token, {"festival_id": f"eq.{ctx.festival_id}", "select": "*"})
    if not row:
        return {"credits_paise": 0, "debits_paise": 0, "balance_paise": 0, "entry_count": 0}
    return {k: int(row[k]) for k in ("credits_paise", "debits_paise", "balance_paise", "entry_count")}


async def list_transactions(
    db: SupabaseClient,
    ctx: FestivalContext,
    *,
    direction: str | None,
    source_type: str | None,
    search: str | None,
    date_from: str | None,
    date_to: str | None,
    page: int,
    page_size: int,
) -> Page[Any]:
    params: dict[str, str] = {"festival_id": f"eq.{ctx.festival_id}", "select": TX_SELECT, "order": "created_at.desc"}
    if direction:
        params["direction"] = f"eq.{direction}"
    if source_type:
        params["source_type"] = f"eq.{source_type}"
    if date_from and date_to:
        params["and"] = f"(transaction_date.gte.{date_from},transaction_date.lte.{date_to})"
    elif date_from:
        params["transaction_date"] = f"gte.{date_from}"
    elif date_to:
        params["transaction_date"] = f"lte.{date_to}"
    s = parse_search(search)
    if s:
        similar = await fuzzy_ids(db, ctx.token, ctx.festival_id, "transactions", s)
        add_conditions(params, word_groups(s, ["description", "reference"], amount_column="amount_paise", extra=ids_in("id", similar)))
    rows, total = await db.select("transactions", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    await _mark_reversed(db, ctx, rows)
    return page_of(rows, total, page, page_size)


async def _mark_reversed(db: SupabaseClient, ctx: FestivalContext, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    ids = ",".join(r["id"] for r in rows)
    reversals, _ = await db.select(
        "transactions", ctx.token, {"reversal_of": f"in.({ids})", "select": "id,reversal_of,created_at,description"}
    )
    by_original = {r["reversal_of"]: r for r in reversals}
    for r in rows:
        r["reversed_by"] = by_original.get(r["id"])


async def get_transaction(db: SupabaseClient, ctx: FestivalContext, tx_id: str) -> dict[str, Any]:
    validate_uuid(tx_id)
    row = await db.select_one(
        "transactions", ctx.token, {"id": f"eq.{tx_id}", "festival_id": f"eq.{ctx.festival_id}", "select": TX_SELECT}
    )
    if not row:
        raise NotFoundError("Transaction not found")
    await _mark_reversed(db, ctx, [row])
    if row.get("reversal_of"):
        row["original"] = await db.select_one("transactions", ctx.token, {"id": f"eq.{row['reversal_of']}", "select": "*"})
    # Link to the business record that produced the entry
    source = row["source_type"] if row["source_type"] != "reversal" else (row.get("original") or {}).get("source_type")
    table = {"collection": "collections", "auction": "auctions", "expense": "expenses"}.get(source or "")
    row["source"] = None
    if table and row.get("source_id"):
        row["source"] = await db.select_one(table, ctx.token, {"id": f"eq.{row['source_id']}", "select": "*"})
        row["source_kind"] = source
    return row


async def reverse_transaction(db: SupabaseClient, ctx: FestivalContext, tx_id: str, reason: str) -> dict[str, Any]:
    validate_uuid(tx_id)
    reversal = await db.rpc("reverse_transaction", ctx.token, {"p_transaction": tx_id, "p_reason": reason})
    return reversal
