"""WhatsApp Business Cloud API: sending, template mapping, log and webhook."""

import hashlib
import hmac
import json

import httpx
import pytest

from app.core.config import get_settings
from app.services import whatsapp_service as svc
from tests.conftest import FESTIVAL_ID, headers

MAPPING = {"thank_you": {"name": "chandha_thank_you", "language": "en", "params": ["name", "amount", "festival"]}}


@pytest.fixture
def meta(monkeypatch):
    """Configured API settings and a fake Graph API that records every request."""
    for key, value in {
        "WHATSAPP_PHONE_NUMBER_ID": "1234567890", "WHATSAPP_ACCESS_TOKEN": "EAAtest",
        "WHATSAPP_BUSINESS_ACCOUNT_ID": "999", "WHATSAPP_VERIFY_TOKEN": "ganesha", "WHATSAPP_APP_SECRET": "shh",
    }.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.headers["authorization"] == "Bearer EAAtest"
        path = request.url.path
        if path.endswith("/1234567890/messages"):
            body = json.loads(request.content)
            if body["to"] == "919000000000":
                return httpx.Response(400, json={"error": {"message": "(#131030) Recipient not in allowed list", "code": 131030}})
            return httpx.Response(200, json={"messages": [{"id": f"wamid.{body['to']}"}]})
        if path.endswith("/1234567890"):
            return httpx.Response(200, json={"display_phone_number": "+1 555 0100", "verified_name": "Test", "quality_rating": "GREEN"})
        if path.endswith("/999/message_templates"):
            return httpx.Response(200, json={"data": [
                {"name": "hello_world", "language": "en_US", "status": "APPROVED", "category": "UTILITY",
                 "components": [{"type": "BODY", "text": "Hello World"}]},
                {"name": "chandha_thank_you", "language": "en", "status": "APPROVED", "category": "UTILITY",
                 "components": [{"type": "BODY", "text": "Namaste {{1}}, thank you for {{2}} to {{3}}."}]},
            ]})
        return httpx.Response(404, json={"error": {"message": "nope", "code": 100}})

    monkeypatch.setattr(svc, "transport", httpx.MockTransport(handler))
    yield calls
    get_settings.cache_clear()


def test_phone_and_param_cleaning():
    assert svc.normalize_phone("98480 12345") == "919848012345"
    assert svc.normalize_phone("+91 98480-12345") == "919848012345"
    assert svc.normalize_phone("098480 12345") == "919848012345"
    assert svc.normalize_phone("+1 555 010 0100") == "15550100100"
    assert svc.normalize_phone("12345") is None
    assert svc.clean_param("") == "-"
    assert svc.clean_param("line one\nline two") == "line one · line two"
    assert svc.clean_param("a      b") == "a   b"


def test_not_configured(client):
    assert client.get("/api/v1/whatsapp/status", headers=headers()).json()["configured"] is False
    response = client.post("/api/v1/whatsapp/send", headers=headers(),
                           json={"kind": "thank_you", "recipients": [{"phone": "9848012345"}]})
    assert response.status_code == 503 and response.json()["error"]["code"] == "whatsapp_not_configured"


def test_status_and_templates(client, meta):
    data = client.get("/api/v1/whatsapp/status", headers=headers()).json()
    assert data["connected"] is True and data["phone"] == "+1 555 0100" and data["webhook_ready"] is True
    templates = client.get("/api/v1/whatsapp/templates", headers=headers()).json()
    thanks = next(t for t in templates if t["name"] == "chandha_thank_you")
    assert thanks["param_count"] == 3 and thanks["status"] == "APPROVED"
    # Only admins see the template list
    assert client.get("/api/v1/whatsapp/templates", headers=headers("member-token")).status_code == 403


def test_send_needs_a_mapped_template(client, fake_db, meta):
    response = client.post("/api/v1/whatsapp/send", headers=headers(),
                           json={"kind": "thank_you", "recipients": [{"phone": "9848012345"}]})
    assert response.status_code == 400 and response.json()["error"]["code"] == "whatsapp_template_missing"


def test_send_fills_values_in_order_and_logs(client, fake_db, meta):
    fake_db.tables["festivals"][0]["whatsapp_api_templates"] = MAPPING
    body = {"kind": "thank_you", "recipients": [
        {"name": "Ravi", "phone": "98480 12345", "vars": {"name": "Ravi", "amount": "₹1,116", "festival": "Ganesh 2026"}},
        {"name": "Not allowed", "phone": "9000000000", "vars": {"name": "X"}},
        {"name": "Bad", "phone": "123456", "vars": {}},
    ]}
    data = client.post("/api/v1/whatsapp/send", headers=headers("member-token"), json=body).json()
    assert data["sent"] == 1 and data["failed"] == 2 and data["logged"] is True
    ok, blocked, bad = data["results"]
    assert ok["ok"] and ok["wa_message_id"] == "wamid.919848012345"
    assert "allowed list" in blocked["error"] and bad["error"] == "Not a valid phone number."

    sent = [json.loads(c.content) for c in meta if c.method == "POST"]
    assert len(sent) == 2  # the bad number never reaches WhatsApp
    template = sent[0]["template"] if sent[0]["to"] == "919848012345" else sent[1]["template"]
    assert template["name"] == "chandha_thank_you" and template["language"] == {"code": "en"}
    assert [p["text"] for p in template["components"][0]["parameters"]] == ["Ravi", "₹1,116", "Ganesh 2026"]
    # Missing values become "-" (WhatsApp refuses empty ones)
    other = sent[1]["template"] if sent[0]["to"] == "919848012345" else sent[0]["template"]
    assert [p["text"] for p in other["components"][0]["parameters"]] == ["X", "-", "-"]

    log = fake_db.tables["whatsapp_messages"]
    assert {(r["to_phone"], r["status"]) for r in log} == {("919848012345", "sent"), ("919000000000", "failed")}
    assert all(r["festival_id"] == FESTIVAL_ID and r["kind"] == "thank_you" for r in log)


def test_send_validation(client, meta):
    too_many = {"kind": "thank_you", "recipients": [{"phone": "9848012345"}] * 101}
    assert client.post("/api/v1/whatsapp/send", headers=headers(), json=too_many).status_code == 422
    assert client.post("/api/v1/whatsapp/send", headers=headers(),
                       json={"kind": "spam", "recipients": [{"phone": "9848012345"}]}).status_code == 422


def test_test_send(client, fake_db, meta):
    data = client.post("/api/v1/whatsapp/test", headers=headers(), json={"phone": "9848012345"}).json()
    assert data["ok"] and data["to"] == "919848012345"
    sent = json.loads(meta[-1].content)
    assert sent["template"] == {"name": "hello_world", "language": {"code": "en_US"}}
    failed = client.post("/api/v1/whatsapp/test", headers=headers(), json={"phone": "9000000000"})
    assert failed.status_code == 502 and "allowed list" in failed.json()["error"]["message"]
    assert [r["kind"] for r in fake_db.tables["whatsapp_messages"]] == ["test", "test"]
    assert client.post("/api/v1/whatsapp/test", headers=headers("member-token"), json={"phone": "9848012345"}).status_code == 403


def test_template_mapping_saved_with_festival(client, fake_db):
    response = client.patch("/api/v1/settings/festival", headers=headers(), json={"whatsapp_api_templates": MAPPING})
    assert response.status_code == 200, response.text
    assert fake_db.tables["festivals"][0]["whatsapp_api_templates"] == MAPPING
    for bad in ({"spam": MAPPING["thank_you"]},
                {"thank_you": {"name": "Has Spaces", "language": "en", "params": []}},
                {"thank_you": {"name": "ok", "language": "english", "params": []}},
                {"thank_you": {"name": "ok", "language": "en", "params": ["password"]}}):
        assert client.patch("/api/v1/settings/festival", headers=headers(), json={"whatsapp_api_templates": bad}).status_code == 422


def _signed(body: dict, secret: str = "shh") -> tuple[bytes, dict]:
    raw = json.dumps(body).encode()
    sig = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return raw, {"X-Hub-Signature-256": sig, "Content-Type": "application/json"}


def test_webhook_verify(client, meta):
    ok = client.get("/api/v1/whatsapp/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "ganesha", "hub.challenge": "42"})
    assert ok.status_code == 200 and ok.text == "42"
    bad = client.get("/api/v1/whatsapp/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "x", "hub.challenge": "42"})
    assert bad.status_code == 403


def test_webhook_records_status(client, fake_db, meta, monkeypatch):
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service")
    get_settings.cache_clear()
    body = {"entry": [{"changes": [{"value": {"statuses": [
        {"id": "wamid.A", "status": "delivered"},
        {"id": "wamid.B", "status": "failed", "errors": [{"code": 131026, "title": "Undeliverable"}]},
        {"id": "wamid.C", "status": "deleted"},
    ]}}]}]}
    raw, hdrs = _signed(body)
    data = client.post("/api/v1/whatsapp/webhook", content=raw, headers=hdrs).json()
    assert data == {"ok": True, "updated": 2}
    calls = [args for fn, args in fake_db.service_rpc_calls if fn == "whatsapp_status_update"]
    assert calls[0] == {"p_wa_message_id": "wamid.A", "p_status": "delivered", "p_error": None}
    assert calls[1]["p_status"] == "failed" and "could not deliver" in calls[1]["p_error"]
    # Wrong signature: nothing recorded
    raw, hdrs = _signed(body, "wrong")
    assert client.post("/api/v1/whatsapp/webhook", content=raw, headers=hdrs).status_code == 403
    assert len(fake_db.service_rpc_calls) == 2
