from fastapi import APIRouter, Depends, Query, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import Permission
from app.core.security import CurrentUser, get_current_user
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.auth import FestivalCreate, FestivalLink, FestivalNext, FestivalPrevious, FestivalUpdate, OpeningBalanceUpdate
from app.services import audit_service, member_service

router = APIRouter(tags=["settings"])


@router.get("/settings/festivals")
async def list_festivals(user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)):
    return await member_service.list_festivals(db, user.token)


@router.post("/settings/festivals", status_code=status.HTTP_201_CREATED)
async def create_festival(payload: FestivalCreate, user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)):
    """Create a festival. The first festival bootstraps its creator as admin."""
    return await member_service.create_festival(db, user, payload)


@router.post("/settings/festival/next", status_code=status.HTTP_201_CREATED)
async def start_next_festival(
    payload: FestivalNext,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Start next year's festival from the current one (donors, committee, budgets, balance)."""
    return await member_service.start_next_festival(db, ctx, payload)


@router.post("/settings/festival/previous", status_code=status.HTTP_201_CREATED)
async def add_previous_festival(
    payload: FestivalPrevious,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Add an earlier year before this festival (donors copied back so old amounts can be entered)."""
    return await member_service.add_previous_festival(db, ctx, payload)


@router.post("/settings/festival/carry-forward")
async def carry_forward_balance(ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    """Bring last year's closing balance into this festival as its opening balance."""
    return await member_service.carry_forward_balance(db, ctx)


@router.post("/settings/festival/opening-balance")
async def set_opening_balance(
    payload: OpeningBalanceUpdate,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Change this festival's opening balance (old entry reversed, new one posted; 0 removes it)."""
    return await member_service.set_opening_balance(db, ctx, payload.amount_paise)


@router.post("/settings/festival/carry-forward/remove")
async def remove_opening_balance(ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    """Don't carry last year's balance: reverse this festival's opening balance entry."""
    return await member_service.remove_opening_balance(db, ctx)


@router.post("/settings/festival/link-previous")
async def link_previous_festival(
    payload: FestivalLink,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Mark another festival as last year's edition of this one and match donors by phone."""
    return await member_service.link_previous_festival(db, ctx, payload)


@router.post("/settings/festival/unlink-previous")
async def unlink_previous_festival(ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    """Undo a wrong previous-year link (ledger entries are kept)."""
    return await member_service.unlink_previous_festival(db, ctx)


@router.patch("/settings/festival")
async def update_festival(
    payload: FestivalUpdate,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    return await member_service.update_festival(db, ctx, payload)


@router.post("/settings/festival/activate")
async def activate_festival(ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)), db: SupabaseClient = Depends(get_db)):
    return await member_service.activate_festival(db, ctx)


@router.get("/audit-logs", tags=["audit"])
async def audit_logs(
    table_name: str | None = Query(default=None, max_length=40),
    action: str | None = Query(default=None, max_length=10),
    record_id: str | None = None,
    actor_id: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=1000),
    ctx: FestivalContext = Depends(require(Permission.AUDIT_VIEW)),
    db: SupabaseClient = Depends(get_db),
):
    return await audit_service.list_audit_logs(
        db, ctx, table_name=table_name, action=action, record_id=record_id, actor_id=actor_id, page=page, page_size=page_size
    )
