from fastapi import APIRouter, Depends

from app.core.dependencies import FestivalContext, require
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.imports import ImportRequest
from app.services import import_service

router = APIRouter(prefix="/imports", tags=["imports"])


@router.post("/preview")
async def preview_import(
    payload: ImportRequest,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """What the import would do, row by row. Nothing is saved."""
    return await import_service.run_import(db, ctx, payload, dry_run=True)


@router.post("")
async def run_import(
    payload: ImportRequest,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Save the rows: donors and years are matched or created, Chandha is
    saved as Collected (with receipts), bills as pending approval. Rows
    already imported are skipped."""
    return await import_service.run_import(db, ctx, payload, dry_run=False)
