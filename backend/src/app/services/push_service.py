"""Push notifications: devices that opted in, and messages about festival events.

Sending is best effort: a failure never affects the action that caused it.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Iterable

import httpx

from app.core import background
from app.core.config import get_settings
from app.core.dependencies import FestivalContext
from app.core.http import http_client
from app.core.exceptions import AppError
from app.core.security import CurrentUser
from app.database.supabase_client import SupabaseClient
from app.services import webpush

log = logging.getLogger(__name__)
SEND_TIMEOUT = 6.0


def format_inr(paise: int | None) -> str:
    """₹1,00,000 (Indian grouping, whole rupees)."""
    rupees = round((paise or 0) / 100)
    sign, digits = ("-" if rupees < 0 else ""), str(abs(rupees))
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups) + "," + tail
    return f"{sign}₹{digits}"


def config() -> dict[str, Any]:
    s = get_settings()
    return {"enabled": s.push_enabled, "public_key": s.vapid_public_key or None}


async def subscribe(db: SupabaseClient, user: CurrentUser, endpoint: str, p256dh: str, auth: str, user_agent: str | None) -> None:
    if not get_settings().push_enabled:
        raise AppError("Notifications are not set up on the server yet.", status_code=503, code="push_disabled")
    await db.rpc("save_push_subscription", user.token, {"p_endpoint": endpoint, "p_p256dh": p256dh, "p_auth": auth, "p_user_agent": user_agent})


async def unsubscribe(db: SupabaseClient, user: CurrentUser, endpoint: str) -> None:
    await db.rpc("forget_push_subscription", user.token, {"p_endpoint": endpoint})


async def _send_all(rows: list[dict[str, Any]], message: dict[str, Any]) -> tuple[int, list[str]]:
    s = get_settings()

    async def one(row: dict[str, Any]) -> tuple[str, int]:
        sub = webpush.Subscription(row["endpoint"], row["p256dh"], row["auth"])
        try:
            status = await webpush.send(sub, message, public_key=s.vapid_public_key, private_key=s.vapid_private_key, subject=s.vapid_subject)
        except Exception as exc:  # noqa: BLE001 - one bad device must not stop the rest
            log.warning("push to %s failed: %s", row["endpoint"][:40], exc)
            status = 0
        return row["endpoint"], status

    results = await asyncio.gather(*(one(r) for r in rows))
    sent = sum(1 for _, st in results if 200 <= st < 300)
    gone = [ep for ep, st in results if st in (404, 410)]
    return sent, gone


async def send_test(db: SupabaseClient, user: CurrentUser) -> dict[str, int]:
    if not get_settings().push_enabled:
        raise AppError("Notifications are not set up on the server yet.", status_code=503, code="push_disabled")
    rows, _ = await db.select("push_subscriptions", user.token, {"user_id": f"eq.{user.id}", "select": "endpoint,p256dh,auth"})
    message = {"title": "Chanda Book", "body": "Notifications are on for this device.", "url": "/", "tag": "test"}
    sent, gone = await _send_all(rows or [], message)
    for endpoint in gone:
        await unsubscribe(db, user, endpoint)
    return {"devices": len(rows or []), "sent": sent}


async def notify(
    db: SupabaseClient,
    ctx: FestivalContext,
    *,
    title: str,
    body: str,
    url: str,
    tag: str,
    permission: str | None = None,
    users: Iterable[str | None] = (),
) -> int:
    """Tell members with `permission` and/or the given users (never the person acting).

    During a request this only queues the work: it runs after the response is
    sent (returns 0). Outside a request it sends at once and returns the
    number of devices reached.
    """
    if not get_settings().push_enabled:
        return 0
    targets = [u for u in users if u and u != ctx.user.id]
    if not permission and not targets:
        return 0
    message = {"title": title, "body": body[:180], "url": url, "tag": tag}

    async def later() -> None:
        # The request's own connection is closed by now: use a fresh one.
        if isinstance(db, SupabaseClient):
            async with http_client(timeout=httpx.Timeout(10.0, connect=5.0)) as http:
                await _deliver(SupabaseClient(db.settings, http), ctx, message, permission, targets)
        else:
            await _deliver(db, ctx, message, permission, targets)

    if background.defer(later):
        return 0
    return await _deliver(db, ctx, message, permission, targets)


async def _deliver(db: SupabaseClient, ctx: FestivalContext, message: dict[str, Any], permission: str | None, targets: list[str]) -> int:
    try:
        rows = await db.rpc("push_targets", ctx.token, {"p_festival": ctx.festival_id, "p_permission": permission, "p_users": targets})
        rows = rows if isinstance(rows, list) else []
        if not rows:
            return 0
        sent, gone = await asyncio.wait_for(_send_all(rows, message), timeout=SEND_TIMEOUT)
        if gone:
            await db.rpc("drop_push_endpoints", ctx.token, {"p_festival": ctx.festival_id, "p_endpoints": gone})
        return sent
    except Exception as exc:  # noqa: BLE001 - notifications never break the action
        log.warning("push notify failed: %s", exc)
        return 0
