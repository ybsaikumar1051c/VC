from typing import Literal

from fastapi import APIRouter, Depends, Header, Query, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.exceptions import PermissionDeniedError
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.expense import (
    CategoryCreate,
    CategoryUpdate,
    ExpenseBulk,
    ExpenseCreate,
    ExpenseDecision,
    ExpensePayment,
    ExpenseReason,
    ExpenseReverse,
    ExpenseUpdate,
)
from app.services import expense_service

router = APIRouter(prefix="/expenses", tags=["expenses"])


def _can_manage_categories(ctx: FestivalContext) -> None:
    if not (ctx.can(Permission.SETTINGS_MANAGE) or ctx.can(Permission.EXPENSES_APPROVE)):
        raise PermissionDeniedError("Only admins or treasurers can manage categories.")


@router.get("")
async def list_expenses(
    status_: Literal["pending", "approved", "rejected", "paid", "reversed"] | None = Query(default=None, alias="status"),
    category_id: str | None = None,
    search: str | None = Query(default=None, max_length=80),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=1000),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    return await expense_service.list_expenses(
        db, ctx, status=status_, category_id=category_id, search=search, page=page, page_size=page_size
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_expense(
    payload: ExpenseCreate,
    idempotency_key: str | None = Header(default=None, max_length=100),
    ctx: FestivalContext = Depends(require(Permission.EXPENSES_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    return await expense_service.create_expense(db, ctx, payload, idempotency_key)


# What each bulk action needs: the same permission as the single-bill endpoint.
_BULK_NEEDS = {
    "approve": (Permission.EXPENSES_APPROVE,),
    "reject": (Permission.EXPENSES_APPROVE,),
    "pending": (Permission.EXPENSES_CREATE,),
    "pay": (Permission.EXPENSES_PAY,),
    "reverse": (Permission.TRANSACTIONS_REVERSE,),
}


@router.post("/bulk")
async def bulk_change(payload: ExpenseBulk, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    """Change the status of many bills at once. Returns which were done and which failed (and why)."""
    for permission in _BULK_NEEDS[payload.action]:
        if not ctx.can(permission):
            raise PermissionDeniedError(f"Your role ({ctx.role_code}) cannot perform: {permission.value}")
    return await expense_service.bulk_change(db, ctx, payload)


@router.get("/categories")
async def list_categories(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await expense_service.list_categories(db, ctx)


@router.post("/categories", status_code=status.HTTP_201_CREATED)
async def create_category(payload: CategoryCreate, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    _can_manage_categories(ctx)
    return await expense_service.create_category(db, ctx, payload)


@router.patch("/categories/{category_id}")
async def update_category(
    category_id: str, payload: CategoryUpdate, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)
):
    _can_manage_categories(ctx)
    return await expense_service.update_category(db, ctx, category_id, payload)


@router.get("/{expense_id}")
async def get_expense(expense_id: str, ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await expense_service.get_expense(db, ctx, expense_id)


@router.patch("/{expense_id}")
async def update_expense(
    expense_id: str,
    payload: ExpenseUpdate,
    ctx: FestivalContext = Depends(require(Permission.EXPENSES_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Edit a bill. A new amount or category on an approved bill sends it back for approval;
    editing a rejected bill resubmits it; a paid bill's amount is locked."""
    return await expense_service.update_expense(db, ctx, expense_id, payload)


@router.post("/{expense_id}/reopen")
async def reopen_expense(
    expense_id: str,
    payload: ExpenseReason,
    ctx: FestivalContext = Depends(require(Permission.EXPENSES_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Move an approved or rejected bill back to pending."""
    return await expense_service.reopen_expense(db, ctx, expense_id, payload.reason)


@router.post("/{expense_id}/reverse")
async def reverse_expense(
    expense_id: str,
    payload: ExpenseReverse,
    ctx: FestivalContext = Depends(require(Permission.TRANSACTIONS_REVERSE)),
    db: SupabaseClient = Depends(get_db),
):
    """Undo a paid bill: posts a reversal entry and marks it reversed."""
    return await expense_service.reverse_expense(db, ctx, expense_id, payload.reason)


@router.post("/{expense_id}/decision")
async def decide_expense(
    expense_id: str,
    payload: ExpenseDecision,
    ctx: FestivalContext = Depends(require(Permission.EXPENSES_APPROVE)),
    db: SupabaseClient = Depends(get_db),
):
    """Approve or reject a pending expense."""
    return await expense_service.decide_expense(db, ctx, expense_id, payload)


@router.post("/{expense_id}/pay")
async def pay_expense(
    expense_id: str,
    payload: ExpensePayment,
    ctx: FestivalContext = Depends(require(Permission.EXPENSES_PAY)),
    db: SupabaseClient = Depends(get_db),
):
    """Record payment of an approved expense: posts one ledger debit."""
    return await expense_service.pay_expense(db, ctx, expense_id, payload)
