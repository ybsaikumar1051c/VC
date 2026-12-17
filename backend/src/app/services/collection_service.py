"""Chandha collections and donors."""

from __future__ import annotations

from typing import Any

from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import ConflictError, NotFoundError, PermissionDeniedError
from app.core.permissions import Permission
from app.database.supabase_client import SupabaseClient
from app.schemas.collection import CollectionBulkStatus, CollectionCreate, CollectionUpdate, DonorCreate, DonorUpdate
from app.schemas.common import Page
from app.services import bulk
from app.services._query import add_conditions, fuzzy_ids, ids_in, page_of, parse_search, word_groups
from app.utils.dates import today_ist
from app.utils.reference import make_reference

COLLECTION_SELECT = (
    "*,donor:donors!inner(id,full_name,official_name,phone,area),"
    "collector:users!collections_collected_by_fkey(id,full_name),"
    "verifier:users!collections_verified_by_fkey(id,full_name)"
)


# ---------------------------------------------------------------- donors
DONOR_SORTS = {
    "name": "full_name.asc",
    "this_year": "total_paise.desc,full_name.asc",
    "last_year": "previous_total_paise.desc.nullslast,full_name.asc",
    "recent": "created_at.desc",
}


async def list_donors(
    db: SupabaseClient,
    ctx: FestivalContext,
    *,
    search: str | None,
    area: str | None,
    given: str | None = None,
    sort: str = "name",
    page: int,
    page_size: int,
) -> Page[Any]:
    """Donors with this year's received total and last year's (when carried over)."""
    params: dict[str, str] = {
        "festival_id": f"eq.{ctx.festival_id}",
        "select": "*",
        "order": DONOR_SORTS.get(sort, DONOR_SORTS["name"]),
    }
    s = parse_search(search)
    if s:
        similar = await fuzzy_ids(db, ctx.token, ctx.festival_id, "donors", s)
        add_conditions(params, word_groups(s, ["full_name", "official_name", "phone", "area", "email"], phone_column="phone", extra=ids_in("id", similar)))
    if area:
        params["area"] = f"eq.{area}"
    if given == "yes":
        params["has_given"] = "is.true"
    elif given == "no":
        params["has_given"] = "is.false"
    rows, total = await db.select("donor_summaries", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    return page_of(rows, total, page, page_size)


async def get_donor(db: SupabaseClient, ctx: FestivalContext, donor_id: str) -> dict[str, Any]:
    validate_uuid(donor_id)
    donor = await db.select_one("donor_summaries", ctx.token, {"id": f"eq.{donor_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "*"})
    if not donor:
        raise NotFoundError("Donor not found")
    cols, _ = await db.select(
        "collections", ctx.token, {"donor_id": f"eq.{donor_id}", "select": "*", "order": "collected_on.desc"}
    )
    donor["collections"] = cols
    donor["total_paise"] = sum(c["amount_paise"] for c in cols if c["status"] == "received")
    return donor


async def donor_history(db: SupabaseClient, ctx: FestivalContext, donor_id: str) -> dict[str, Any]:
    validate_uuid(donor_id)
    # 404 unless the donor is on this festival's list
    if not await db.select_one("donors", ctx.token, {"id": f"eq.{donor_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "id"}):
        raise NotFoundError("Donor not found")
    return await db.rpc("donor_history", ctx.token, {"p_donor": donor_id})


async def create_donor(db: SupabaseClient, ctx: FestivalContext, payload: DonorCreate) -> dict[str, Any]:
    if not (ctx.can(Permission.DONORS_MANAGE) or ctx.can(Permission.COLLECTIONS_CREATE)):
        raise PermissionDeniedError("You cannot add donors")
    data = payload.model_dump(exclude_none=True)
    data["festival_id"] = ctx.festival_id
    try:
        rows = await db.insert("donors", ctx.token, data)
    except ConflictError as exc:
        raise ConflictError("A donor with this phone number already exists.") from exc
    return rows[0]


async def update_donor(db: SupabaseClient, ctx: FestivalContext, donor_id: str, payload: DonorUpdate) -> dict[str, Any]:
    validate_uuid(donor_id)
    data = payload.model_dump(exclude_unset=True)
    if "official_name" in data and not (data["official_name"] or "").strip():
        data["official_name"] = None  # cleared: receipts and messages use the list name again
    rows = await db.update("donors", ctx.token, {"id": f"eq.{donor_id}", "festival_id": f"eq.{ctx.festival_id}"}, data)
    if not rows:
        raise NotFoundError("Donor not found")
    return rows[0]


# ---------------------------------------------------------------- collections
async def list_collections(
    db: SupabaseClient,
    ctx: FestivalContext,
    *,
    status: str | None,
    payment_mode: str | None,
    search: str | None,
    donor_id: str | None,
    date_from: str | None,
    date_to: str | None,
    page: int,
    page_size: int,
) -> Page[Any]:
    params: dict[str, str] = {
        "festival_id": f"eq.{ctx.festival_id}",
        "select": COLLECTION_SELECT,
        "order": "created_at.desc",
    }
    if status == "cancelled":
        params["status"] = "in.(rejected,reversed)"
    elif status:
        params["status"] = f"eq.{status}"
    if payment_mode:
        params["payment_mode"] = f"eq.{payment_mode}"
    if donor_id:
        params["donor_id"] = f"eq.{validate_uuid(donor_id)}"
    if date_from and date_to:
        params["and"] = f"(collected_on.gte.{date_from},collected_on.lte.{date_to})"
    elif date_from:
        params["collected_on"] = f"gte.{date_from}"
    elif date_to:
        params["collected_on"] = f"lte.{date_to}"
    s = parse_search(search)
    if s:
        # Donor name / phone / area live on donors: find those donors first.
        donor_params: dict[str, str] = {"festival_id": f"eq.{ctx.festival_id}", "select": "id"}
        add_conditions(donor_params, word_groups(s, ["full_name", "official_name", "area"], phone_column="phone"))
        donors, _ = await db.select("donors", ctx.token, donor_params, limit=200)
        similar = await fuzzy_ids(db, ctx.token, ctx.festival_id, "donors", s)
        donor_ids = list(dict.fromkeys([d["id"] for d in donors] + similar))[:250]
        extra = ids_in("donor_id", donor_ids)
        conditions = word_groups(s, ["reference", "notes"], amount_column="amount_paise", extra=extra)
        add_conditions(params, conditions)
    rows, total = await db.select("collections", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    return page_of(rows, total, page, page_size)


async def get_collection(db: SupabaseClient, ctx: FestivalContext, collection_id: str) -> dict[str, Any]:
    validate_uuid(collection_id)
    row = await db.select_one(
        "collections",
        ctx.token,
        {"id": f"eq.{collection_id}", "festival_id": f"eq.{ctx.festival_id}", "select": COLLECTION_SELECT},
    )
    if not row:
        raise NotFoundError("Collection not found")
    row["receipt"] = await db.select_one(
        "receipts",
        ctx.token,
        {
            "source_type": "eq.collection",
            "source_id": f"eq.{collection_id}",
            "select": "*",
            # the live receipt first; cancelled ones (after a correction) after it
            "order": "cancelled_at.asc.nullsfirst,issued_at.desc",
        },
    )
    official = ((row.get("donor") or {}).get("official_name") or "").strip()
    if row["receipt"] and official:
        row["receipt"]["donor_name"] = official  # receipts issued before the official name was added
    row["transactions"], _ = await db.select(
        "transactions", ctx.token, {"source_id": f"eq.{collection_id}", "select": "*", "order": "created_at.asc"}
    )
    row["attachments"], _ = await db.select(
        "file_attachments", ctx.token, {"entity_type": "eq.collection", "entity_id": f"eq.{collection_id}", "select": "*"}
    )
    return row


async def create_collection(
    db: SupabaseClient, ctx: FestivalContext, payload: CollectionCreate, idempotency_key: str | None
) -> dict[str, Any]:
    reference = make_reference("collection", idempotency_key)

    # Idempotent replay: same key -> return the record created the first time.
    if idempotency_key:
        existing = await db.select_one("collections", ctx.token, {"reference": f"eq.{reference}", "select": "id"})
        if existing:
            return await get_collection(db, ctx, existing["id"])

    donor_id = payload.donor_id
    if donor_id:
        validate_uuid(donor_id, "donor id")
    elif payload.new_donor:
        donor_id = (await create_donor(db, ctx, payload.new_donor))["id"]
    else:
        raise ConflictError("Choose an existing donor or enter new donor details.")

    data = {
        "festival_id": ctx.festival_id,
        "donor_id": donor_id,
        "amount_paise": payload.amount_paise,
        "payment_mode": payload.payment_mode,
        "payment_reference": payload.payment_reference,
        "collected_on": (payload.collected_on or today_ist()).isoformat(),
        "notes": payload.notes,
        "reference": reference,
        "collected_by": ctx.user.id,
    }
    try:
        row = (await db.insert("collections", ctx.token, data))[0]
    except ConflictError:
        existing = await db.select_one("collections", ctx.token, {"reference": f"eq.{reference}", "select": "id"})
        if existing:
            return await get_collection(db, ctx, existing["id"])
        raise

    if payload.verify_now:
        await db.rpc("update_collection", ctx.token, {"p_collection": row["id"], "p_status": "received"})
    return await get_collection(db, ctx, row["id"])


async def verify_collection(db: SupabaseClient, ctx: FestivalContext, collection_id: str) -> dict[str, Any]:
    validate_uuid(collection_id)
    await db.rpc("verify_collection", ctx.token, {"p_collection": collection_id})
    return await get_collection(db, ctx, collection_id)


async def update_collection(db: SupabaseClient, ctx: FestivalContext, collection_id: str, payload: CollectionUpdate) -> dict[str, Any]:
    """Set Collected / Pending / Cancelled or correct the amount. The database reverses
    and re-posts ledger credits and receipts, so the ledger is never edited."""
    validate_uuid(collection_id)
    exists = await db.select_one(
        "collections", ctx.token, {"id": f"eq.{collection_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "id"}
    )
    if not exists:
        raise NotFoundError("Collection not found")
    await db.rpc(
        "update_collection",
        ctx.token,
        {"p_collection": collection_id, "p_status": payload.status, "p_amount_paise": payload.amount_paise, "p_reason": payload.reason},
    )
    return await get_collection(db, ctx, collection_id)


async def bulk_status(db: SupabaseClient, ctx: FestivalContext, payload: CollectionBulkStatus) -> dict[str, Any]:
    """Collected / Pending / Cancelled for many Chandha entries in one request.

    Each goes through the same database function as a single change. Collected
    ones are done in list order, so their receipt numbers follow the list.
    """
    for collection_id in payload.ids:
        validate_uuid(collection_id)
    rows, _ = await db.select(
        "collections", ctx.token, {"id": f"in.({','.join(payload.ids)})", "festival_id": f"eq.{ctx.festival_id}", "select": "id,status"}
    )
    by_id = {r["id"]: r for r in rows}
    rows = [by_id[i] for i in payload.ids if i in by_id]

    async def apply(row: dict[str, Any]) -> None:
        await db.rpc(
            "update_collection",
            ctx.token,
            {"p_collection": row["id"], "p_status": payload.status, "p_amount_paise": None, "p_reason": payload.reason},
        )

    done, failed = await bulk.run_each(rows, apply, concurrency=1 if payload.status == "received" else bulk.CONCURRENCY)
    return {"done": [r["id"] for r in done], "failed": bulk.missing(payload.ids, rows, "Chandha") + failed}


async def reject_collection(db: SupabaseClient, ctx: FestivalContext, collection_id: str, reason: str) -> dict[str, Any]:
    validate_uuid(collection_id)
    await db.rpc("reject_collection", ctx.token, {"p_collection": collection_id, "p_reason": reason})
    return await get_collection(db, ctx, collection_id)
