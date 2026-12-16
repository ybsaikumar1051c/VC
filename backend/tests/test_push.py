"""Push notification routes, and who is told about bill events."""

import uuid

import pytest

from app.core.config import get_settings
from app.services import push_service, webpush
from tests.conftest import FESTIVAL_ID, USERS, headers

MEMBER_ID = USERS["member-token"]["id"]
TREASURER_ID = USERS["treasurer-token"]["id"]
DEVICE = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc", "p256dh": "B" + "x" * 86, "auth": "a" * 22}


@pytest.fixture
def push_on(monkeypatch):
    """Turn push on (keys set) and capture what would be sent."""
    monkeypatch.setenv("VAPID_PUBLIC_KEY", "pub")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "priv")
    get_settings.cache_clear()
    sent = []

    async def fake_send(sub, message, **kwargs):
        sent.append((sub.endpoint, message))
        return 410 if "gone" in sub.endpoint else 201

    monkeypatch.setattr(webpush, "send", fake_send)
    yield sent
    get_settings.cache_clear()


def _category(fake_db):
    cat = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "name": "Lighting", "color": "#2563eb"}
    fake_db.tables.setdefault("expense_categories", []).append(cat)
    return cat


def _submit(client, fake_db, token="member-token"):
    payload = {"category_id": _category(fake_db)["id"], "title": "Tent hire", "amount_paise": 250000}
    return client.post("/api/v1/expenses", headers=headers(token), json=payload).json()


def test_format_inr_indian_grouping():
    assert push_service.format_inr(250000) == "₹2,500"
    assert push_service.format_inr(12345678900) == "₹12,34,56,789"
    assert push_service.format_inr(0) == "₹0"


def test_config_reports_disabled_without_keys(client):
    assert client.get("/api/v1/push/config").json() == {"enabled": False, "public_key": None}


def test_config_gives_public_key(client, push_on):
    assert client.get("/api/v1/push/config").json() == {"enabled": True, "public_key": "pub"}


def test_subscribe_saves_device(client, fake_db, push_on):
    body = {"endpoint": DEVICE["endpoint"], "keys": {"p256dh": DEVICE["p256dh"], "auth": DEVICE["auth"]}, "user_agent": "Android"}
    response = client.post("/api/v1/push/subscribe", headers=headers("member-token"), json=body)
    assert response.status_code == 204, response.text
    assert fake_db.rpc_calls[-1] == (
        "save_push_subscription",
        {"p_endpoint": DEVICE["endpoint"], "p_p256dh": DEVICE["p256dh"], "p_auth": DEVICE["auth"], "p_user_agent": "Android"},
    )


def test_subscribe_rejects_non_https_endpoint(client, push_on):
    body = {"endpoint": "http://evil.example/x", "keys": {"p256dh": DEVICE["p256dh"], "auth": DEVICE["auth"]}}
    assert client.post("/api/v1/push/subscribe", headers=headers("member-token"), json=body).status_code == 422


def test_subscribe_needs_sign_in(client, push_on):
    body = {"endpoint": DEVICE["endpoint"], "keys": {"p256dh": DEVICE["p256dh"], "auth": DEVICE["auth"]}}
    assert client.post("/api/v1/push/subscribe", json=body).status_code == 401


def test_subscribe_when_push_not_set_up(client):
    body = {"endpoint": DEVICE["endpoint"], "keys": {"p256dh": DEVICE["p256dh"], "auth": DEVICE["auth"]}}
    assert client.post("/api/v1/push/subscribe", headers=headers("member-token"), json=body).status_code == 503


def test_send_test_to_own_devices(client, fake_db, push_on):
    fake_db.tables["push_subscriptions"] = [{"user_id": MEMBER_ID, **DEVICE}]
    response = client.post("/api/v1/push/test", headers=headers("member-token"))
    assert response.json() == {"devices": 1, "sent": 1}
    assert push_on[0][1]["tag"] == "test"


def test_new_bill_tells_approvers(client, fake_db, push_on):
    fake_db.rpc_results["push_targets"] = [DEVICE]
    _submit(client, fake_db)
    call = [c for c in fake_db.rpc_calls if c[0] == "push_targets"][-1]
    assert call[1] == {"p_festival": FESTIVAL_ID, "p_permission": "expenses.approve", "p_users": []}
    endpoint, message = push_on[-1]
    assert message["title"] == "New bill to approve"
    assert message["body"] == "Tent hire · ₹2,500"
    assert message["url"].startswith("/expenses/")


def test_approval_tells_payers_and_submitter(client, fake_db, push_on):
    expense = _submit(client, fake_db)
    fake_db.rpc_results["push_targets"] = [DEVICE]
    client.post(f"/api/v1/expenses/{expense['id']}/decision", headers=headers("treasurer-token"), json={"decision": "approved"})
    call = [c for c in fake_db.rpc_calls if c[0] == "push_targets"][-1]
    assert call[1]["p_permission"] == "expenses.pay"
    assert call[1]["p_users"] == [MEMBER_ID]
    assert push_on[-1][1]["title"] == "Bill approved"


def test_no_notice_to_yourself(client, fake_db, push_on):
    """Rejecting a bill you submitted yourself: nobody else to tell."""
    expense = _submit(client, fake_db, token="treasurer-token")
    calls_before = len([c for c in fake_db.rpc_calls if c[0] == "push_targets"])
    client.post(f"/api/v1/expenses/{expense['id']}/decision", headers=headers("treasurer-token"), json={"decision": "rejected", "remarks": "dup"})
    calls_after = len([c for c in fake_db.rpc_calls if c[0] == "push_targets"])
    assert calls_after == calls_before  # rejecting your own bill: no one to tell


def test_gone_devices_are_dropped(client, fake_db, push_on):
    gone = {**DEVICE, "endpoint": "https://fcm.googleapis.com/fcm/send/gone"}
    fake_db.rpc_results["push_targets"] = [DEVICE, gone]
    _submit(client, fake_db)
    drop = [c for c in fake_db.rpc_calls if c[0] == "drop_push_endpoints"][-1]
    assert drop[1] == {"p_festival": FESTIVAL_ID, "p_endpoints": [gone["endpoint"]]}


def test_push_failure_never_breaks_the_action(client, fake_db, push_on, monkeypatch):
    async def boom(*a, **k):
        raise RuntimeError("push service down")

    monkeypatch.setattr(webpush, "send", boom)
    fake_db.rpc_results["push_targets"] = [DEVICE]
    payload = {"category_id": _category(fake_db)["id"], "title": "Tent hire", "amount_paise": 250000}
    response = client.post("/api/v1/expenses", headers=headers("member-token"), json=payload)
    assert response.status_code == 201
