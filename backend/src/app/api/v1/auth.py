from fastapi import APIRouter, Depends

from app.core.security import CurrentUser, get_current_user
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.auth import ProfileUpdate
from app.services import member_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me")
async def me(user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)):
    """Current user, their festivals and the permissions they hold in each."""
    return await member_service.me(db, user)


@router.patch("/profile")
async def update_profile(payload: ProfileUpdate, user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)):
    return await member_service.update_profile(db, user, payload)
