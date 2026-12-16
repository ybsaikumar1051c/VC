from typing import Literal

from fastapi import APIRouter, Depends, status

from app.core.dependencies import FestivalContext, get_festival_context, require
from app.core.permissions import ALL_PERMISSIONS, Permission
from app.core.security import CurrentUser, get_current_user
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.auth import MemberInvite, MemberUpdate, RolePermissionsUpdate
from app.services import member_service

router = APIRouter(prefix="/members", tags=["members"])


@router.get("")
async def list_members(ctx: FestivalContext = Depends(get_festival_context), db: SupabaseClient = Depends(get_db)):
    return await member_service.list_members(db, ctx)


@router.post("", status_code=status.HTTP_201_CREATED)
async def invite_member(
    payload: MemberInvite,
    ctx: FestivalContext = Depends(require(Permission.MEMBERS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Add a committee member. New emails receive a Supabase invitation."""
    return await member_service.invite_member(db, ctx, payload)


@router.get("/roles")
async def list_roles(user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)):
    return {"roles": await member_service.list_roles(db, user.token), "permissions": ALL_PERMISSIONS}


@router.patch("/roles/{code}")
async def update_role(
    code: Literal["treasurer", "member"],
    payload: RolePermissionsUpdate,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    return await member_service.update_role_permissions(db, ctx, code, payload.permissions)


@router.post("/{member_id}/resend-invite")
async def resend_invite(
    member_id: str,
    ctx: FestivalContext = Depends(require(Permission.MEMBERS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Email a fresh invite (or a set-password link if they already have an account)."""
    return await member_service.resend_invite(db, ctx, member_id)


@router.post("/{member_id}/send-password-reset")
async def send_password_reset(
    member_id: str,
    ctx: FestivalContext = Depends(require(Permission.MEMBERS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Email the member a link to set a new password."""
    return await member_service.send_password_reset(db, ctx, member_id)


@router.patch("/{member_id}")
async def update_member(
    member_id: str,
    payload: MemberUpdate,
    ctx: FestivalContext = Depends(require(Permission.MEMBERS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    return await member_service.update_member(db, ctx, member_id, payload)
