from datetime import date

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import FestivalContext, get_festival_context
from app.core.exceptions import AppError
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.services import report_service

router = APIRouter(prefix="/reports", tags=["reports"])


def _check(date_from: date | None, date_to: date | None) -> None:
    if date_from and date_to and date_to < date_from:
        raise AppError("'to' date must be on or after 'from' date", status_code=422, code="validation_error")


@router.get("/summary")
async def summary(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    _check(date_from, date_to)
    return await report_service.summary(db, ctx, date_from, date_to)


@router.get("/collections")
async def collections(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    _check(date_from, date_to)
    return await report_service.collection_report(db, ctx, date_from, date_to)


@router.get("/expenses")
async def expenses(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    _check(date_from, date_to)
    return await report_service.expense_report(db, ctx, date_from, date_to)


@router.get("/balance-sheet")
async def balance_sheet(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await report_service.balance_sheet(db, ctx)


@router.get("/comparison")
async def comparison(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    """This festival compared with previous years of the same festival."""
    return await report_service.comparison(db, ctx)
