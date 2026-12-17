"""Expenses, categories and approvals."""

from __future__ import annotations

from typing import Any

from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import ConflictError, NotFoundError
from app.database.supabase_client import SupabaseClient
from app.schemas.common import Page
from app.schemas.expense import CategoryCreate, CategoryUpdate, ExpenseBulk, ExpenseCreate, ExpenseDecision, ExpensePayment, ExpenseUpdate
from app.services._query import add_conditions, fuzzy_ids, ids_in, page_of, parse_search, word_groups
from app.services import bulk, push_service
from app.utils.dates import today_ist
from app.utils.reference import make_reference

EXPENSE_SELECT = (
    "*,category:expense_categories(id,name,color),"
    "submitter:users!expenses_submitted_by_fkey(id,full_name),"
    "approver:users!expenses_approved_by_fkey(id,full_name),"
    "payer:users!expenses_paid_by_fkey(id,full_name)"
)


# ---------------------------------------------------------------- categories
async def list_categories(db: SupabaseClient, ctx: FestivalContext) -> list[dict[str, Any]]:
    cats, _ = await db.select(
        "expense_categories", ctx.token, {"festival_id": f"eq.{ctx.festival_id}", "select": "*", "order": "name.asc"}
    )
    spent, _ = await db.select(
        "expenses",
        ctx.token,
        {"festival_id": f"eq.{ctx.festival_id}", "status": "in.(pending,approved,paid)", "select": "category_id,status,amount_paise"},
    )
    for c in cats:
        mine = [e for e in spent if e["category_id"] == c["id"]]
        c["paid_paise"] = sum(e["amount_paise"] for e in mine if e["status"] == "paid")
        c["committed_paise"] = sum(e["amount_paise"] for e in mine if e["status"] in ("pending", "approved"))
        c["expense_count"] = len(mine)
    return cats


async def create_category(db: SupabaseClient, ctx: FestivalContext, payload: CategoryCreate) -> dict[str, Any]:
    data = payload.model_dump(exclude_none=True)
    data["festival_id"] = ctx.festival_id
    try:
        return (await db.insert("expense_categories", ctx.token, data))[0]
    except ConflictError as exc:
        raise ConflictError("A category with this name already exists.") from exc


async def update_category(db: SupabaseClient, ctx: FestivalContext, category_id: str, payload: CategoryUpdate) -> dict[str, Any]:
    validate_uuid(category_id)
    rows = await db.update(
        "expense_categories",
        ctx.token,
        {"id": f"eq.{category_id}", "festival_id": f"eq.{ctx.festival_id}"},
        payload.model_dump(exclude_unset=True),
    )
    if not rows:
        raise NotFoundError("Category not found")
    return rows[0]


# ---------------------------------------------------------------- expenses
async def list_expenses(
    db: SupabaseClient,
    ctx: FestivalContext,
    *,
    status: str | None,
    category_id: str | None,
    search: str | None,
    page: int,
    page_size: int,
) -> Page[Any]:
    params: dict[str, str] = {"festival_id": f"eq.{ctx.festival_id}", "select": EXPENSE_SELECT, "order": "expense_date.desc,created_at.desc"}
    if status:
        params["status"] = f"eq.{status}"
    if category_id:
        params["category_id"] = f"eq.{validate_uuid(category_id)}"
    s = parse_search(search)
    if s:
        similar = await fuzzy_ids(db, ctx.token, ctx.festival_id, "expenses", s)
        add_conditions(params, word_groups(s, ["title", "vendor", "reference", "description"], amount_column="amount_paise", extra=ids_in("id", similar)))
    rows, total = await db.select("expenses", ctx.token, params, count=True, offset=(page - 1) * page_size, limit=page_size)
    return page_of(rows, total, page, page_size)


async def get_expense(db: SupabaseClient, ctx: FestivalContext, expense_id: str) -> dict[str, Any]:
    validate_uuid(expense_id)
    row = await db.select_one(
        "expenses", ctx.token, {"id": f"eq.{expense_id}", "festival_id": f"eq.{ctx.festival_id}", "select": EXPENSE_SELECT}
    )
    if not row:
        raise NotFoundError("Expense not found")
    row["approvals"], _ = await db.select(
        "approvals",
        ctx.token,
        {"expense_id": f"eq.{expense_id}", "select": "*,decider:users!approvals_decided_by_fkey(id,full_name)", "order": "created_at.asc"},
    )
    row["attachments"], _ = await db.select(
        "file_attachments",
        ctx.token,
        {"entity_type": "eq.expense", "entity_id": f"eq.{expense_id}", "select": "*", "order": "created_at.asc"},
    )
    row["transactions"], _ = await db.select(
        "transactions", ctx.token, {"source_id": f"eq.{expense_id}", "select": "*", "order": "created_at.asc"}
    )
    return row


async def create_expense(db: SupabaseClient, ctx: FestivalContext, payload: ExpenseCreate, idempotency_key: str | None) -> dict[str, Any]:
    validate_uuid(payload.category_id, "category id")
    reference = make_reference("expense", idempotency_key)
    data = {
        "festival_id": ctx.festival_id,
        "category_id": payload.category_id,
        "title": payload.title.strip(),
        "vendor": (payload.vendor or "").strip() or None,
        "description": payload.description,
        "amount_paise": payload.amount_paise,
        "expense_date": (payload.expense_date or today_ist()).isoformat(),
        "reference": reference,
        "submitted_by": ctx.user.id,
    }
    try:
        row = (await db.insert("expenses", ctx.token, data))[0]
    except ConflictError:
        row = await db.select_one("expenses", ctx.token, {"reference": f"eq.{reference}", "select": "id"})
        if not row:
            raise
    expense = await get_expense(db, ctx, row["id"])
    if expense.get("status") == "pending":
        await push_service.notify(
            db, ctx, permission="expenses.approve", tag="bill-approve", url=f"/expenses/{expense['id']}",
            title="New bill to approve", body=f"{expense['title']} · {push_service.format_inr(expense['amount_paise'])}",
        )
    return expense


async def decide_expense(db: SupabaseClient, ctx: FestivalContext, expense_id: str, payload: ExpenseDecision) -> dict[str, Any]:
    validate_uuid(expense_id)
    await db.rpc(
        "decide_expense", ctx.token, {"p_expense": expense_id, "p_decision": payload.decision, "p_remarks": payload.remarks}
    )
    expense = await get_expense(db, ctx, expense_id)
    amount = push_service.format_inr(expense.get("amount_paise"))
    if payload.decision == "approved":
        await push_service.notify(
            db, ctx, permission="expenses.pay", users=[expense.get("submitted_by")], tag="bill-approved", url=f"/expenses/{expense_id}",
            title="Bill approved", body=f"{expense['title']} · {amount} · ready to pay",
        )
    else:
        reason = f" · {payload.remarks}" if payload.remarks else ""
        await push_service.notify(
            db, ctx, users=[expense.get("submitted_by")], tag="bill-rejected", url=f"/expenses/{expense_id}",
            title="Bill rejected", body=f"{expense['title']} · {amount}{reason}",
        )
    return expense


async def pay_expense(db: SupabaseClient, ctx: FestivalContext, expense_id: str, payload: ExpensePayment) -> dict[str, Any]:
    validate_uuid(expense_id)
    params: dict[str, Any] = {"p_expense": expense_id, "p_payment_mode": payload.payment_mode, "p_payment_reference": payload.payment_reference}
    if payload.paid_on is not None:
        params["p_paid_on"] = payload.paid_on.isoformat()
    await db.rpc("pay_expense", ctx.token, params)
    expense = await get_expense(db, ctx, expense_id)
    await push_service.notify(
        db, ctx, users=[expense.get("submitted_by")], tag="bill-paid", url=f"/expenses/{expense_id}",
        title="Bill paid", body=f"{expense['title']} · {push_service.format_inr(expense.get('amount_paise'))}",
    )
    return expense


async def _ensure_in_festival(db: SupabaseClient, ctx: FestivalContext, expense_id: str) -> None:
    validate_uuid(expense_id)
    row = await db.select_one("expenses", ctx.token, {"id": f"eq.{expense_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "id"})
    if not row:
        raise NotFoundError("Expense not found")


async def update_expense(db: SupabaseClient, ctx: FestivalContext, expense_id: str, payload: ExpenseUpdate) -> dict[str, Any]:
    """Edit a bill. The database decides what happens to its status (see migration 016)."""
    await _ensure_in_festival(db, ctx, expense_id)
    changes = payload.model_dump(mode="json", exclude_unset=True)
    if changes.get("category_id"):
        validate_uuid(changes["category_id"], "category id")
    for key in ("vendor", "description"):
        if key in changes and changes[key] is None:
            changes[key] = ""
    await db.rpc("update_expense", ctx.token, {"p_expense": expense_id, "p_changes": changes})
    return await get_expense(db, ctx, expense_id)


async def reopen_expense(db: SupabaseClient, ctx: FestivalContext, expense_id: str, reason: str | None) -> dict[str, Any]:
    await _ensure_in_festival(db, ctx, expense_id)
    await db.rpc("reopen_expense", ctx.token, {"p_expense": expense_id, "p_reason": reason})
    return await get_expense(db, ctx, expense_id)


async def reverse_expense(db: SupabaseClient, ctx: FestivalContext, expense_id: str, reason: str) -> dict[str, Any]:
    await _ensure_in_festival(db, ctx, expense_id)
    await db.rpc("reverse_expense_payment", ctx.token, {"p_expense": expense_id, "p_reason": reason})
    return await get_expense(db, ctx, expense_id)


# ---------------------------------------------------------------- many at once
async def bulk_change(db: SupabaseClient, ctx: FestivalContext, payload: ExpenseBulk) -> dict[str, Any]:
    """One status change for many bills: one request, one summary notification.

    Every bill goes through the same database function as the single action.
    """
    for expense_id in payload.ids:
        validate_uuid(expense_id)
    rows, _ = await db.select(
        "expenses",
        ctx.token,
        {
            "id": f"in.({','.join(payload.ids)})",
            "festival_id": f"eq.{ctx.festival_id}",
            "select": "id,title,amount_paise,status,submitted_by,expense_date",
        },
    )
    by_id = {r["id"]: r for r in rows}
    rows = [by_id[i] for i in payload.ids if i in by_id]  # the order they were sent in
    today = today_ist().isoformat()
    reason = (payload.reason or "").strip() or None

    async def apply(e: dict[str, Any]) -> None:
        if payload.action == "approve":
            await db.rpc("decide_expense", ctx.token, {"p_expense": e["id"], "p_decision": "approved", "p_remarks": reason or "Approved"})
        elif payload.action == "reject":
            if e["status"] == "approved":
                await db.rpc("reopen_expense", ctx.token, {"p_expense": e["id"], "p_reason": reason})
            await db.rpc("decide_expense", ctx.token, {"p_expense": e["id"], "p_decision": "rejected", "p_remarks": reason})
        elif payload.action == "pending":
            await db.rpc("reopen_expense", ctx.token, {"p_expense": e["id"], "p_reason": reason})
        elif payload.action == "reverse":
            await db.rpc("reverse_expense_payment", ctx.token, {"p_expense": e["id"], "p_reason": reason})
        else:  # pay
            params: dict[str, Any] = {"p_expense": e["id"], "p_payment_mode": payload.payment_mode, "p_payment_reference": payload.payment_reference}
            if payload.own_date:
                own = str(e.get("expense_date") or "")[:10]
                params["p_paid_on"] = own if own and own < today else today
            elif payload.paid_on is not None:
                params["p_paid_on"] = payload.paid_on.isoformat()
            await db.rpc("pay_expense", ctx.token, params)

    done, failed = await bulk.run_each(rows, apply)
    failed = bulk.missing(payload.ids, rows, "Bill") + failed
    await _notify_bulk(db, ctx, payload, done, reason)
    return {"done": [e["id"] for e in done], "failed": failed}


def _summary(bills: list[dict[str, Any]]) -> tuple[int, str]:
    return len(bills), push_service.format_inr(sum(e.get("amount_paise") or 0 for e in bills))


async def _notify_bulk(db: SupabaseClient, ctx: FestivalContext, payload: ExpenseBulk, done: list[dict[str, Any]], reason: str | None) -> None:
    if not done or payload.action in ("pending", "reverse"):
        return
    if payload.action == "approve":
        n, total = _summary(done)
        one = done[0]
        await push_service.notify(
            db, ctx, permission="expenses.pay", users=[e.get("submitted_by") for e in done], tag="bill-approved",
            url=f"/expenses/{one['id']}" if n == 1 else "/expenses?status=approved",
            title="Bill approved" if n == 1 else f"{n} bills approved",
            body=f"{one['title']} · {total} · ready to pay" if n == 1 else f"{total} in total · ready to pay",
        )
        return
    # Rejected or paid: each submitter hears about their own bills only.
    groups: dict[str, list[dict[str, Any]]] = {}
    for e in done:
        if e.get("submitted_by"):
            groups.setdefault(e["submitted_by"], []).append(e)
    rejected = payload.action == "reject"
    for submitter, bills in groups.items():
        n, total = _summary(bills)
        one = bills[0]
        extra = f" · {reason}" if rejected and reason else ""
        await push_service.notify(
            db, ctx, users=[submitter], tag="bill-rejected" if rejected else "bill-paid",
            url=f"/expenses/{one['id']}" if n == 1 else f"/expenses?status={'rejected' if rejected else 'paid'}",
            title=("Bill rejected" if rejected else "Bill paid") if n == 1 else f"{n} bills {'rejected' if rejected else 'paid'}",
            body=(f"{one['title']} · {total}" if n == 1 else f"{total} in total") + extra,
        )

