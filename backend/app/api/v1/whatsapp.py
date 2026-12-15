"""Automatic WhatsApp sending (WhatsApp Business Cloud API) and its webhook."""

import json
import logging

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import PlainTextResponse

from app.core.config import get_settings
from app.core.dependencies import FestivalContext, require
from app.core.exceptions import AppError, PermissionDeniedError
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.schemas.whatsapp import SendRequest, TestSendRequest
from app.services import whatsapp_service

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])
log = logging.getLogger(__name__)


@router.get("/status")
async def whatsapp_status(_: FestivalContext = Depends(require(Permission.COLLECTIONS_CREATE))):
    """Is automatic sending set up, and which business number sends."""
    return await whatsapp_service.status()


@router.get("/templates")
async def whatsapp_templates(_: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE))):
    """Templates in the WhatsApp Business account (needs WHATSAPP_BUSINESS_ACCOUNT_ID)."""
    return await whatsapp_service.list_templates()


@router.post("/send")
async def whatsapp_send(
    payload: SendRequest,
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Send one message kind to up to 100 people with its approved template.
    Each person's result comes back; every message is logged."""
    return await whatsapp_service.send(db, ctx, payload)


@router.post("/test")
async def whatsapp_test(
    payload: TestSendRequest,
    ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE)),
    db: SupabaseClient = Depends(get_db),
):
    """Send Meta's hello_world template to one number."""
    return await whatsapp_service.send_test(db, ctx, payload.phone)


@router.get("/messages")
async def whatsapp_messages(
    limit: int = Query(default=100, ge=1, le=500),
    ctx: FestivalContext = Depends(require(Permission.COLLECTIONS_CREATE)),
    db: SupabaseClient = Depends(get_db),
):
    """Messages sent through the API, newest first, with delivery status."""
    return await whatsapp_service.message_log(db, ctx, limit)


# ------------------------------------------------------------------ Meta webhook (no login)
@router.get("/webhook", include_in_schema=False)
async def whatsapp_webhook_verify(
    mode: str = Query(default="", alias="hub.mode"),
    token: str = Query(default="", alias="hub.verify_token"),
    challenge: str = Query(default="", alias="hub.challenge"),
):
    secret = get_settings().whatsapp_verify_token
    if not secret or mode != "subscribe" or token != secret:
        raise PermissionDeniedError("Webhook verify token does not match.")
    return PlainTextResponse(challenge)


@router.post("/webhook", include_in_schema=False)
async def whatsapp_webhook(request: Request, db: SupabaseClient = Depends(get_db)):
    settings = get_settings()
    if not settings.whatsapp_app_secret:
        raise AppError("Webhook is not set up (WHATSAPP_APP_SECRET).", status_code=503, code="not_configured")
    body = await request.body()
    if not whatsapp_service.verify_signature(body, request.headers.get("x-hub-signature-256"), settings.whatsapp_app_secret):
        raise PermissionDeniedError("Bad webhook signature.")
    try:
        payload = json.loads(body or b"{}")
    except ValueError:
        return {"ok": True, "updated": 0}
    if not settings.supabase_service_role_key:
        log.warning("WhatsApp webhook: SUPABASE_SERVICE_ROLE_KEY missing, delivery status not saved")
        return {"ok": True, "updated": 0}
    updated = await whatsapp_service.record_statuses(db, payload if isinstance(payload, dict) else {})
    return {"ok": True, "updated": updated}
