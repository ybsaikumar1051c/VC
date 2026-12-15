"""FastAPI dependencies: festival context and permission guards."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from fastapi import Depends, Header, Query

from app.core.exceptions import AppError, PermissionDeniedError
from app.core.permissions import Permission, has_permission
from app.core.security import CurrentUser, get_current_user
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient

UUID_RE = re.compile(r"^[0-9a-fA-F-]{36}$")


@dataclass
class FestivalContext:
    festival_id: str
    user: CurrentUser
    role_code: str
    permissions: list[str] = field(default_factory=list)

    @property
    def token(self) -> str:
        return self.user.token

    def can(self, permission: Permission | str) -> bool:
        return has_permission(self.permissions, permission)


def validate_uuid(value: str, name: str = "id") -> str:
    if not UUID_RE.match(value):
        raise AppError(f"Invalid {name}", status_code=422, code="validation_error")
    return value


async def get_festival_context(
    x_festival_id: str | None = Header(default=None),
    festival_id: str | None = Query(default=None, description="Alternative to the X-Festival-Id header"),
    user: CurrentUser = Depends(get_current_user),
    db: SupabaseClient = Depends(get_db),
) -> FestivalContext:
    fid = x_festival_id or festival_id
    if not fid:
        raise AppError("Select a festival first (X-Festival-Id header missing).", status_code=400, code="festival_required")
    validate_uuid(fid, "festival id")
    membership = await db.select_one(
        "festival_members",
        user.token,
        {
            "festival_id": f"eq.{fid}",
            "user_id": f"eq.{user.id}",
            "is_active": "eq.true",
            "select": "role_code,roles(permissions)",
        },
    )
    if not membership:
        raise PermissionDeniedError("You are not a member of this festival.")
    permissions = (membership.get("roles") or {}).get("permissions") or []
    return FestivalContext(festival_id=fid, user=user, role_code=membership["role_code"], permissions=permissions)


def require(permission: Permission):
    """Dependency factory: ``ctx = Depends(require(Permission.EXPENSES_PAY))``."""

    async def _guard(ctx: FestivalContext = Depends(get_festival_context)) -> FestivalContext:
        if not ctx.can(permission):
            raise PermissionDeniedError(f"Your role ({ctx.role_code}) cannot perform: {permission.value}")
        return ctx

    return _guard
