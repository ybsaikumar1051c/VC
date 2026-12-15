"""Automatic WhatsApp sending through Meta's WhatsApp Business Cloud API.

Messages to people who have not written to the committee first must use a
template that Meta has approved. Each app message kind (thank you, pending
reminder, festival wishes…) is mapped in Settings to one approved template,
its language and the order of its {{1}}, {{2}}… values. Every message sent is
logged in ``whatsapp_messages``; Meta's webhook later moves its status to
delivered / read / failed.

The access token lives only in the API's settings: never in the database or
the browser.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import re
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.dependencies import FestivalContext
from app.core.exceptions import AppError, NotFoundError, UpstreamError
from app.database.supabase_client import SupabaseClient
from app.schemas.whatsapp import SendRequest

GRAPH_URL = "https://graph.facebook.com"
# Tests swap this for an httpx.MockTransport.
transport: httpx.AsyncBaseTransport | None = None
PARALLEL = 5

FRIENDLY_ERRORS = {
    190: "The WhatsApp access token has expired or is wrong. Put a new one in the API settings (WHATSAPP_ACCESS_TOKEN).",
    131030: "This number is not on the test number's allowed list. Add it in Meta → WhatsApp → API Setup, or use your real business number.",
    131026: "WhatsApp could not deliver to this number (it may not be on WhatsApp).",
    132001: "Template not found in this language. Check the template name and language in Settings → WhatsApp Business API.",
    132000: "The template needs a different number of values. Fix the values order in Settings → WhatsApp Business API.",
    132012: "A value is in the wrong format for this template.",
    132015: "This template is paused by Meta (low quality). Use another template.",
    132016: "This template is disabled by Meta. Use another template.",
    131056: "Too many messages to this number in a short time. Try again later.",
    130429: "Sending too fast. Try again in a minute.",
    131048: "Meta is limiting this number because of spam reports. Try again later.",
    133010: "The business phone number is not registered with WhatsApp yet.",
    131031: "The WhatsApp Business account is locked or restricted. Check WhatsApp Manager.",
    131042: "Payment problem on the WhatsApp Business account. Add a payment method in WhatsApp Manager.",
}


class NotConfiguredError(AppError):
    status_code = 503
    code = "whatsapp_not_configured"


def _require_config(settings: Settings) -> None:
    if not settings.whatsapp_enabled:
        raise NotConfiguredError(
            "Automatic WhatsApp is not set up. Put WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN in the API settings."
        )


def normalize_phone(raw: str) -> str | None:
    """WhatsApp wants the full number with country code and no +: 10 digits → 91 + number."""
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 10:
        return "91" + digits
    if 11 <= len(digits) <= 15 and not digits.startswith("0"):
        return digits
    return None


def clean_param(value: str | None) -> str:
    """Template values may not be empty, hold new lines / tabs, or 4+ spaces in a row."""
    text = re.sub(r"\s*[\r\n\t]+\s*", " · ", str(value or "")).strip()
    text = re.sub(r" {4,}", "   ", text)
    return text[:1000] or "-"


def explain_error(payload: Any, status: int) -> str:
    error = payload.get("error") if isinstance(payload, dict) else None
    if not isinstance(error, dict):
        return f"WhatsApp answered with an error ({status})."
    code = error.get("code")
    if code in FRIENDLY_ERRORS:
        return FRIENDLY_ERRORS[code]
    details = (error.get("error_data") or {}).get("details") if isinstance(error.get("error_data"), dict) else None
    message = details or error.get("message") or f"WhatsApp answered with an error ({status})."
    return f"{message} (code {code})" if code else str(message)


class GraphClient:
    def __init__(self, settings: Settings, http: httpx.AsyncClient):
        self.settings = settings
        self.http = http
        self.base = f"{GRAPH_URL}/{settings.whatsapp_api_version}"

    async def call(self, method: str, path: str, *, params: dict | None = None, json: Any = None) -> dict[str, Any]:
        headers = {"Authorization": f"Bearer {self.settings.whatsapp_access_token}"}
        try:
            response = await self.http.request(method, f"{self.base}/{path}", headers=headers, params=params, json=json)
        except httpx.HTTPError as exc:
            raise UpstreamError(f"Could not reach WhatsApp: {exc.__class__.__name__}") from exc
        try:
            payload = response.json()
        except ValueError:
            payload = {}
        if response.status_code >= 400:
            raise UpstreamError(explain_error(payload, response.status_code))
        return payload if isinstance(payload, dict) else {}


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0), transport=transport)


# ------------------------------------------------------------------ read
async def status() -> dict[str, Any]:
    settings = get_settings()
    info: dict[str, Any] = {
        "configured": settings.whatsapp_enabled,
        "templates_available": bool(settings.whatsapp_business_account_id),
        "webhook_ready": bool(settings.whatsapp_verify_token and settings.whatsapp_app_secret),
        "api_version": settings.whatsapp_api_version,
    }
    if not settings.whatsapp_enabled:
        return info
    async with _client() as http:
        try:
            data = await GraphClient(settings, http).call(
                "GET", settings.whatsapp_phone_number_id, params={"fields": "display_phone_number,verified_name,quality_rating"}
            )
        except UpstreamError as exc:
            return {**info, "connected": False, "error": exc.message}
    return {
        **info,
        "connected": True,
        "phone": data.get("display_phone_number"),
        "verified_name": data.get("verified_name"),
        "quality_rating": data.get("quality_rating"),
    }


def _body_text(components: list[dict[str, Any]]) -> str:
    for component in components or []:
        if component.get("type") == "BODY":
            return component.get("text") or ""
    return ""


async def list_templates() -> list[dict[str, Any]]:
    settings = get_settings()
    _require_config(settings)
    if not settings.whatsapp_business_account_id:
        raise NotConfiguredError("Put WHATSAPP_BUSINESS_ACCOUNT_ID in the API settings to list your templates.")
    out: list[dict[str, Any]] = []
    async with _client() as http:
        graph = GraphClient(settings, http)
        data = await graph.call(
            "GET",
            f"{settings.whatsapp_business_account_id}/message_templates",
            params={"fields": "name,status,language,category,components", "limit": 200},
        )
    for item in data.get("data") or []:
        body = _body_text(item.get("components") or [])
        numbers = {int(n) for n in re.findall(r"\{\{\s*(\d+)\s*\}\}", body)}
        has_header_value = any(
            c.get("type") == "HEADER" and "{{" in (c.get("text") or "") or c.get("type") == "HEADER" and c.get("format") in {"IMAGE", "VIDEO", "DOCUMENT"}
            for c in item.get("components") or []
        )
        out.append({
            "name": item.get("name"),
            "language": item.get("language"),
            "status": item.get("status"),
            "category": item.get("category"),
            "body": body,
            "param_count": max(numbers) if numbers else 0,
            "named_params": bool(re.search(r"\{\{\s*[a-z_]+\s*\}\}", body)),
            "has_header_value": has_header_value,
        })
    out.sort(key=lambda t: (t["status"] != "APPROVED", t["name"] or "", t["language"] or ""))
    return out


async def message_log(db: SupabaseClient, ctx: FestivalContext, limit: int = 100) -> list[dict[str, Any]]:
    rows, _ = await db.select(
        "whatsapp_messages",
        ctx.token,
        {"festival_id": f"eq.{ctx.festival_id}", "select": "*", "order": "created_at.desc"},
        limit=limit,
    )
    return rows


# ------------------------------------------------------------------ send
def _template_body(name: str, language: str, values: list[str]) -> dict[str, Any]:
    template: dict[str, Any] = {"name": name, "language": {"code": language}}
    if values:
        template["components"] = [{"type": "body", "parameters": [{"type": "text", "text": v} for v in values]}]
    return template


async def _send_one(graph: GraphClient, to: str, template: dict[str, Any]) -> tuple[str | None, str | None]:
    """(wa_message_id, error)."""
    try:
        data = await graph.call(
            "POST",
            f"{graph.settings.whatsapp_phone_number_id}/messages",
            json={"messaging_product": "whatsapp", "recipient_type": "individual", "to": to, "type": "template", "template": template},
        )
    except UpstreamError as exc:
        return None, exc.message
    messages = data.get("messages") or []
    wa_id = messages[0].get("id") if messages and isinstance(messages[0], dict) else None
    return (wa_id, None) if wa_id else (None, "WhatsApp did not return a message id.")


async def _log(db: SupabaseClient, ctx: FestivalContext, rows: list[dict[str, Any]]) -> bool:
    if not rows:
        return True
    try:
        await db.insert("whatsapp_messages", ctx.token, rows, select="id")
    except AppError:
        return False
    return True


async def _festival_mapping(db: SupabaseClient, ctx: FestivalContext) -> dict[str, Any]:
    festival = await db.select_one("festivals", ctx.token, {"id": f"eq.{ctx.festival_id}", "select": "id,whatsapp_api_templates"})
    if not festival:
        raise NotFoundError("Festival not found")
    return festival.get("whatsapp_api_templates") or {}


async def send(db: SupabaseClient, ctx: FestivalContext, payload: SendRequest) -> dict[str, Any]:
    settings = get_settings()
    _require_config(settings)
    mapping = (await _festival_mapping(db, ctx)).get(payload.kind)
    if not mapping or not mapping.get("name"):
        raise AppError(
            "No approved WhatsApp template is chosen for this message. Set it in Settings → WhatsApp Business API.",
            status_code=400,
            code="whatsapp_template_missing",
        )
    name, language, order = mapping["name"], mapping.get("language") or "en", mapping.get("params") or []

    results: list[dict[str, Any]] = [{} for _ in payload.recipients]
    logs: list[dict[str, Any] | None] = [None for _ in payload.recipients]
    gate = asyncio.Semaphore(PARALLEL)

    async with _client() as http:
        graph = GraphClient(settings, http)

        async def run(i: int) -> None:
            person = payload.recipients[i]
            to = normalize_phone(person.phone)
            if not to:
                results[i] = {"phone": person.phone, "name": person.name, "ok": False, "error": "Not a valid phone number."}
                return
            values = [clean_param(person.vars.get(key)) for key in order]
            async with gate:
                wa_id, error = await _send_one(graph, to, _template_body(name, language, values))
            results[i] = {"phone": person.phone, "to": to, "name": person.name, "ok": wa_id is not None,
                          "wa_message_id": wa_id, "error": error}
            logs[i] = {
                "festival_id": ctx.festival_id, "kind": payload.kind, "recipient_name": (person.name or None) and person.name[:160],
                "to_phone": to, "template_name": name, "language": language, "params": values,
                "wa_message_id": wa_id, "status": "sent" if wa_id else "failed", "error": (error or None) and error[:500],
            }

        await asyncio.gather(*(run(i) for i in range(len(payload.recipients))))

    logged = await _log(db, ctx, [row for row in logs if row])
    sent = sum(1 for r in results if r.get("ok"))
    return {"sent": sent, "failed": len(results) - sent, "logged": logged, "template": name, "results": results}


async def send_test(db: SupabaseClient, ctx: FestivalContext, phone: str) -> dict[str, Any]:
    """Meta's ready-made hello_world template: proves the number and token work."""
    settings = get_settings()
    _require_config(settings)
    to = normalize_phone(phone)
    if not to:
        raise AppError("Not a valid phone number.", status_code=422, code="validation_error")
    async with _client() as http:
        wa_id, error = await _send_one(GraphClient(settings, http), to, _template_body("hello_world", "en_US", []))
    await _log(db, ctx, [{
        "festival_id": ctx.festival_id, "kind": "test", "recipient_name": None, "to_phone": to,
        "template_name": "hello_world", "language": "en_US", "params": [],
        "wa_message_id": wa_id, "status": "sent" if wa_id else "failed", "error": error,
    }])
    if error:
        raise UpstreamError(error)
    return {"ok": True, "to": to, "wa_message_id": wa_id}


# ------------------------------------------------------------------ webhook
def verify_signature(body: bytes, header: str | None, secret: str) -> bool:
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header[7:])


def status_updates(payload: dict[str, Any]) -> list[tuple[str, str, str | None]]:
    """(wa_message_id, status, error) from a webhook body."""
    out = []
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            for item in value.get("statuses") or []:
                wa_id, state = item.get("id"), item.get("status")
                if not wa_id or state not in {"sent", "delivered", "read", "failed"}:
                    continue
                error = None
                if state == "failed":
                    errors = item.get("errors") or [{}]
                    first = errors[0] if isinstance(errors[0], dict) else {}
                    code = first.get("code")
                    error = FRIENDLY_ERRORS.get(code) or (first.get("error_data") or {}).get("details") or first.get("title") or first.get("message") or "Failed"
                out.append((wa_id, state, error))
    return out


async def record_statuses(db: SupabaseClient, payload: dict[str, Any]) -> int:
    updates = status_updates(payload)
    for wa_id, state, error in updates:
        await db.rpc("whatsapp_status_update", None, {"p_wa_message_id": wa_id, "p_status": state, "p_error": error}, service=True)
    return len(updates)
