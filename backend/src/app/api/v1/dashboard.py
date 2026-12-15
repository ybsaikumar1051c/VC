from fastapi import APIRouter, Depends

from app.core.dependencies import FestivalContext, get_festival_context
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.services import report_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("")
async def dashboard(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    """Totals, 30-day cash flow, spend by category and recent ledger entries."""
    return await report_service.dashboard(db, ctx)
