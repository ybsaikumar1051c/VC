"""Committee members, roles and festivals."""

from __future__ import annotations

from typing import Any

from app.core.config import get_settings
from app.core.dependencies import FestivalContext, validate_uuid
from app.core.exceptions import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.core.permissions import expand
from app.core.security import CurrentUser
from app.database.supabase_client import SupabaseClient
from app.schemas.auth import FestivalCreate, FestivalLink, FestivalNext, FestivalPrevious, FestivalUpdate, MemberInvite, MemberUpdate, ProfileUpdate

MEMBER_SELECT = "*,user:users(id,email,full_name,phone,avatar_url),role:roles(code,name)"


# ---------------------------------------------------------------- me / profile
async def me(db: SupabaseClient, user: CurrentUser) -> dict[str, Any]:
    profile = await db.select_one("users", user.token, {"id": f"eq.{user.id}", "select": "*"})
    if not profile:
        profile = {"id": user.id, "email": user.email, "full_name": user.full_name or ""}
    rows, _ = await db.select(
        "festival_members",
        user.token,
        {"user_id": f"eq.{user.id}", "is_active": "eq.true", "select": "role_code,festival:festivals(*),role:roles(name,permissions)"},
    )
    memberships = [
        {
            "festival": r["festival"],
            "role_code": r["role_code"],
            "role_name": (r.get("role") or {}).get("name", r["role_code"]),
            "permissions": expand((r.get("role") or {}).get("permissions") or []),
        }
        for r in rows
        if r.get("festival")
    ]
    memberships.sort(key=lambda m: (not m["festival"]["is_active"], -m["festival"]["year"]))
    active = next((m["festival"]["id"] for m in memberships if m["festival"]["is_active"]), None)
    if active is None and memberships:
        active = memberships[0]["festival"]["id"]
    return {"user": profile, "memberships": memberships, "active_festival_id": active}


async def update_profile(db: SupabaseClient, user: CurrentUser, payload: ProfileUpdate) -> dict[str, Any]:
    rows = await db.update("users", user.token, {"id": f"eq.{user.id}"}, payload.model_dump(exclude_unset=True))
    if not rows:
        raise NotFoundError("Profile not found")
    return rows[0]


# ---------------------------------------------------------------- members
async def list_members(db: SupabaseClient, ctx: FestivalContext) -> list[dict[str, Any]]:
    rows, _ = await db.select(
        "festival_members", ctx.token, {"festival_id": f"eq.{ctx.festival_id}", "select": MEMBER_SELECT, "order": "created_at.asc"}
    )
    return rows


def _password_link_target() -> str | None:
    """Where invite / reset emails send people: the app's set-password page.

    Supabase only honours it when the URL is in Authentication > URL Configuration
    > Redirect URLs; otherwise it falls back to the project's Site URL.
    """
    origins = get_settings().cors_origins
    return origins[0] + "/reset-password" if origins else None


async def _member_email(db: SupabaseClient, ctx: FestivalContext, member_id: str) -> tuple[dict[str, Any], str]:
    if not get_settings().supabase_service_role_key:
        raise AppError("Sending emails requires SUPABASE_SERVICE_ROLE_KEY on the server.", status_code=503, code="not_configured")
    validate_uuid(member_id)
    member = await db.select_one("festival_members", ctx.token, {"id": f"eq.{member_id}", "festival_id": f"eq.{ctx.festival_id}", "select": MEMBER_SELECT})
    email = ((member or {}).get("user") or {}).get("email")
    if not member or not email:
        raise NotFoundError("Member not found")
    return member, email


async def send_password_reset(db: SupabaseClient, ctx: FestivalContext, member_id: str) -> dict[str, Any]:
    """Email a member a link to set a new password (admins, from Committee)."""
    _member, email = await _member_email(db, ctx, member_id)
    await db.send_password_reset(email, _password_link_target())
    return {"sent": "reset", "email": email}


async def resend_invite(db: SupabaseClient, ctx: FestivalContext, member_id: str) -> dict[str, Any]:
    """Send a fresh link to a member whose invite expired or never arrived.

    People who never finished signing up get the invitation again; people who
    already have a password get a set-new-password email instead.
    """
    member, email = await _member_email(db, ctx, member_id)
    target = _password_link_target()
    try:
        await db.invite_user(email, {"full_name": member["user"].get("full_name")}, target)
        return {"sent": "invite", "email": email}
    except AppError as exc:
        text = exc.message.lower()
        if exc.status_code != 422 and "registered" not in text and "exists" not in text:
            raise
    await db.send_password_reset(email, target)
    return {"sent": "reset", "email": email}


async def invite_member(db: SupabaseClient, ctx: FestivalContext, payload: MemberInvite) -> dict[str, Any]:
    settings = get_settings()
    if not settings.supabase_service_role_key:
        raise AppError("Inviting members requires SUPABASE_SERVICE_ROLE_KEY on the server.", status_code=503, code="not_configured")

    email = payload.email.lower()
    existing = await db.find_user_by_email(email)
    if existing:
        user_id = existing["id"]
    else:
        invited = await db.invite_user(email, {"full_name": payload.full_name}, _password_link_target())
        user_id = invited.get("id") or (invited.get("user") or {}).get("id")
        if not user_id:
            raise AppError("Supabase did not return the invited user.", status_code=502, code="upstream_error")

    try:
        rows = await db.insert(
            "festival_members",
            ctx.token,
            {"festival_id": ctx.festival_id, "user_id": user_id, "role_code": payload.role_code},
            select=MEMBER_SELECT,
        )
    except ConflictError as exc:
        raise ConflictError("This person is already a committee member.") from exc
    return rows[0]


async def update_member(db: SupabaseClient, ctx: FestivalContext, member_id: str, payload: MemberUpdate) -> dict[str, Any]:
    validate_uuid(member_id)
    member = await db.select_one("festival_members", ctx.token, {"id": f"eq.{member_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "*"})
    if not member:
        raise NotFoundError("Member not found")
    if member["user_id"] == ctx.user.id:
        raise PermissionDeniedError("You cannot change your own role or status.")
    data = payload.model_dump(exclude_unset=True)
    if not data:
        return member
    await db.update("festival_members", ctx.token, {"id": f"eq.{member_id}"}, data)
    return (await db.select("festival_members", ctx.token, {"id": f"eq.{member_id}", "select": MEMBER_SELECT}))[0][0]


async def list_roles(db: SupabaseClient, token: str) -> list[dict[str, Any]]:
    rows, _ = await db.select("roles", token, {"select": "*", "order": "code.asc"})
    return rows


async def update_role_permissions(db: SupabaseClient, ctx: FestivalContext, code: str, permissions: list[str]) -> dict[str, Any]:
    if code == "admin":
        raise PermissionDeniedError("The admin role always has every permission.")
    if "*" in permissions:
        raise PermissionDeniedError("Only the admin role can have every permission.")
    rows = await db.update("roles", ctx.token, {"code": f"eq.{code}"}, {"permissions": permissions})
    if not rows:
        raise NotFoundError("Role not found")
    return rows[0]


# ---------------------------------------------------------------- festivals
async def list_festivals(db: SupabaseClient, token: str) -> list[dict[str, Any]]:
    rows, _ = await db.select("festivals", token, {"select": "*", "order": "year.desc,created_at.desc"})
    return rows


async def _set_committee(db: SupabaseClient, token: str, festival: Any, payload: Any) -> Any:
    """Save the committee name on a festival just created by an RPC.

    Only when the form sent the field: otherwise the database copies it from
    the previous year (trigger festivals_carry_committee_name).
    """
    if "committee_name" not in payload.model_fields_set or not isinstance(festival, dict) or not festival.get("id"):
        return festival
    name = (payload.committee_name or "").strip() or None
    rows = await db.update("festivals", token, {"id": f"eq.{festival['id']}"}, {"committee_name": name})
    return rows[0] if rows else {**festival, "committee_name": name}


async def create_festival(db: SupabaseClient, user: CurrentUser, payload: FestivalCreate) -> dict[str, Any]:
    festival = await db.rpc(
        "create_festival",
        user.token,
        {
            "p_name": payload.name,
            "p_year": payload.year,
            "p_start_date": payload.start_date.isoformat(),
            "p_end_date": payload.end_date.isoformat(),
            "p_location": payload.location,
            "p_festival_date": payload.festival_date.isoformat() if payload.festival_date else None,
            "p_opening_balance_paise": payload.opening_balance_paise,
            "p_make_active": payload.make_active,
        },
    )
    return await _set_committee(db, user.token, festival, payload)


async def start_next_festival(db: SupabaseClient, ctx: FestivalContext, payload: FestivalNext) -> dict[str, Any]:
    """Create next year's festival from the current one, carrying over what was asked for."""
    festival = await db.rpc(
        "start_next_festival",
        ctx.token,
        {
            "p_from": ctx.festival_id,
            "p_name": payload.name,
            "p_year": payload.year,
            "p_start_date": payload.start_date.isoformat(),
            "p_end_date": payload.end_date.isoformat(),
            "p_location": payload.location,
            "p_festival_date": payload.festival_date.isoformat() if payload.festival_date else None,
            "p_carry_balance": payload.carry_balance,
            "p_copy_donors": payload.copy_donors,
            "p_copy_members": payload.copy_members,
            "p_copy_categories": payload.copy_categories,
            "p_make_active": payload.make_active,
            "p_copy_events": payload.copy_events,
            "p_copy_sponsors": payload.copy_sponsors,
        },
    )
    return await _set_committee(db, ctx.token, festival, payload)


async def add_previous_festival(db: SupabaseClient, ctx: FestivalContext, payload: FestivalPrevious) -> dict[str, Any]:
    """Add an earlier year before the current festival, e.g. to type in old records."""
    festival = await db.rpc(
        "add_previous_festival",
        ctx.token,
        {
            "p_before": ctx.festival_id,
            "p_name": payload.name,
            "p_year": payload.year,
            "p_start_date": payload.start_date.isoformat(),
            "p_end_date": payload.end_date.isoformat(),
            "p_location": payload.location,
            "p_festival_date": payload.festival_date.isoformat() if payload.festival_date else None,
            "p_copy_donors": payload.copy_donors,
        },
    )
    return await _set_committee(db, ctx.token, festival, payload)


async def carry_forward_balance(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    """Post the previous year's closing balance as this year's opening balance (once)."""
    amount = await db.rpc("carry_forward_balance", ctx.token, {"p_festival": ctx.festival_id})
    return {"carried_paise": amount}


async def set_opening_balance(db: SupabaseClient, ctx: FestivalContext, amount_paise: int) -> dict[str, Any]:
    """Set the opening balance to an exact amount (ledger stays append-only)."""
    amount = await db.rpc("set_opening_balance", ctx.token, {"p_festival": ctx.festival_id, "p_amount_paise": amount_paise})
    return {"opening_paise": amount}


async def remove_opening_balance(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    """Reverse the opening balance entry (the ledger keeps both entries)."""
    amount = await db.rpc("remove_opening_balance", ctx.token, {"p_festival": ctx.festival_id})
    return {"removed_paise": amount}


async def link_previous_festival(db: SupabaseClient, ctx: FestivalContext, payload: FestivalLink) -> dict[str, Any]:
    previous = validate_uuid(payload.previous_festival_id, "festival id")
    return await db.rpc("link_previous_festival", ctx.token, {"p_festival": ctx.festival_id, "p_previous": previous})


async def unlink_previous_festival(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    """Undo a wrong previous-year link: this festival becomes its own series again."""
    return await db.rpc("unlink_previous_festival", ctx.token, {"p_festival": ctx.festival_id})


async def update_festival(db: SupabaseClient, ctx: FestivalContext, payload: FestivalUpdate) -> dict[str, Any]:
    data = {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in payload.model_dump(exclude_unset=True).items()}
    if "committee_name" in data:
        data["committee_name"] = (data["committee_name"] or "").strip() or None
    rows = await db.update("festivals", ctx.token, {"id": f"eq.{ctx.festival_id}"}, data)
    if not rows:
        raise NotFoundError("Festival not found")
    return rows[0]


async def activate_festival(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    return await db.rpc("activate_festival", ctx.token, {"p_festival": ctx.festival_id})
