"""Changing many bills / Chandha entries in one request, and work deferred until after the response."""

import asyncio
import uuid

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import background
from app.core.config import get_settings
from app.services import webpush
from tests.conftest import FESTIVAL_ID, USERS, headers

MEMBER_ID = USERS["member-token"]["id"]
OTHER_ID = "cccccccc-0000-0000-0000-000000000009"
DEVICE = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc", "p256dh": "B" + "x" * 86, "auth": "a" * 22}


def _bill(fake_db, status="pending", amount=100000, submitted_by=MEMBER_ID, title="Tent", expense_date="2026-09-10"):
    row = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "title": title, "amount_paise": amount, "status": status,
           "submitted_by": submitted_by, "expense_date": expense_date}
    fake_db.tables.setdefault("expenses", []).append(row)
    return row


def _chandha(fake_db, status="pending"):
    row = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "status": status, "amount_paise": 50000}
    fake_db.tables.setdefault("collections", []).append(row)
    return row


@pytest.fixture
def push_on(monkeypatch):
    monkeypatch.setenv("VAPID_PUBLIC_KEY", "pub")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "priv")
    get_settings.cache_clear()
    sent = []

    async def fake_send(sub, message, **kwargs):
        sent.append(message)
        return 201

    monkeypatch.setattr(webpush, "send", fake_send)
    yield sent
    get_settings.cache_clear()


# ---------------------------------------------------------------- bills
def test_bulk_approve_calls_each_bill_once_in_order(client, fake_db):
    bills = [_bill(fake_db) for _ in range(7)]
    ids = [b["id"] for b in bills]
    r = client.post("/api/v1/expenses/bulk", headers=headers("treasurer-token"), json={"ids": ids, "action": "approve"})
    assert r.status_code == 200, r.text
    assert r.json() == {"done": ids, "failed": []}
    calls = [c[1] for c in fake_db.rpc_calls if c[0] == "decide_expense"]
    assert sorted(c["p_expense"] for c in calls) == sorted(ids)
    assert all(c["p_decision"] == "approved" for c in calls)


def test_bulk_needs_the_actions_permission(client, fake_db):
    bill = _bill(fake_db)
    r = client.post("/api/v1/expenses/bulk", headers=headers("member-token"), json={"ids": [bill["id"]], "action": "approve"})
    assert r.status_code == 403
    assert not [c for c in fake_db.rpc_calls if c[0] == "decide_expense"]


def test_bulk_reports_failures_and_keeps_going(client, fake_db, monkeypatch):
    from app.core.exceptions import ConflictError

    good, bad = _bill(fake_db), _bill(fake_db)
    original = fake_db.rpc

    async def rpc(function, token, args=None):
        if function == "decide_expense" and args["p_expense"] == bad["id"]:
            raise ConflictError("You cannot approve a bill you submitted")
        return await original(function, token, args)

    monkeypatch.setattr(fake_db, "rpc", rpc)
    stranger = str(uuid.uuid4())  # not in this festival
    r = client.post("/api/v1/expenses/bulk", headers=headers("treasurer-token"),
                    json={"ids": [bad["id"], good["id"], stranger], "action": "approve"})
    body = r.json()
    assert body["done"] == [good["id"]]
    assert {f["id"]: f["error"] for f in body["failed"]} == {
        stranger: "Bill not found",
        bad["id"]: "You cannot approve a bill you submitted",
    }


def test_bulk_reject_needs_reason_and_reopens_approved(client, fake_db):
    pending, approved = _bill(fake_db), _bill(fake_db, status="approved")
    ids = [pending["id"], approved["id"]]
    assert client.post("/api/v1/expenses/bulk", headers=headers("treasurer-token"), json={"ids": ids, "action": "reject"}).status_code == 422
    r = client.post("/api/v1/expenses/bulk", headers=headers("treasurer-token"), json={"ids": ids, "action": "reject", "reason": "No bill photo"})
    assert r.json()["done"] == ids
    reopened = [c[1]["p_expense"] for c in fake_db.rpc_calls if c[0] == "reopen_expense"]
    assert reopened == [approved["id"]]


def test_bulk_pay_with_each_bills_own_date(client, fake_db):
    old = _bill(fake_db, status="approved", expense_date="2026-09-12")
    future = _bill(fake_db, status="approved", expense_date="2999-01-01")
    r = client.post("/api/v1/expenses/bulk", headers=headers("admin-token"),
                    json={"ids": [old["id"], future["id"]], "action": "pay", "payment_mode": "cash", "own_date": True})
    assert r.status_code == 200, r.text
    dates = {c[1]["p_expense"]: c[1]["p_paid_on"] for c in fake_db.rpc_calls if c[0] == "pay_expense"}
    assert dates[old["id"]] == "2026-09-12"
    assert dates[future["id"]] < "2999-01-01"  # never in the future: today instead


def test_bulk_pay_needs_payment_mode_and_unique_ids(client, fake_db):
    bill = _bill(fake_db, status="approved")
    h = headers("admin-token")
    assert client.post("/api/v1/expenses/bulk", headers=h, json={"ids": [bill["id"]], "action": "pay"}).status_code == 422
    assert client.post("/api/v1/expenses/bulk", headers=h, json={"ids": [bill["id"], bill["id"]], "action": "pending"}).status_code == 422
    assert client.post("/api/v1/expenses/bulk", headers=h, json={"ids": ["not-a-uuid"], "action": "pending"}).status_code in (400, 422)


def test_bulk_approve_sends_one_summary(client, fake_db, push_on):
    fake_db.rpc_results["push_targets"] = [DEVICE]
    bills = [_bill(fake_db, amount=100000) for _ in range(5)]
    client.post("/api/v1/expenses/bulk", headers=headers("treasurer-token"), json={"ids": [b["id"] for b in bills], "action": "approve"})
    targets = [c for c in fake_db.rpc_calls if c[0] == "push_targets"]
    assert len(targets) == 1
    assert targets[0][1]["p_permission"] == "expenses.pay"
    assert push_on == [{"title": "5 bills approved", "body": "₹5,000 in total · ready to pay", "url": "/expenses?status=approved", "tag": "bill-approved"}]


def test_bulk_paid_tells_each_submitter_about_their_own(client, fake_db, push_on):
    fake_db.rpc_results["push_targets"] = [DEVICE]
    mine = [_bill(fake_db, status="approved", submitted_by=MEMBER_ID) for _ in range(2)]
    theirs = [_bill(fake_db, status="approved", submitted_by=OTHER_ID, title="Lights")]
    client.post("/api/v1/expenses/bulk", headers=headers("admin-token"),
                json={"ids": [b["id"] for b in mine + theirs], "action": "pay", "payment_mode": "upi"})
    users = sorted(tuple(c[1]["p_users"]) for c in fake_db.rpc_calls if c[0] == "push_targets")
    assert users == sorted([(MEMBER_ID,), (OTHER_ID,)])
    titles = sorted(m["title"] for m in push_on)
    assert titles == ["2 bills paid", "Bill paid"]


# ---------------------------------------------------------------- Chandha
def test_chandha_bulk_status(client, fake_db):
    rows = [_chandha(fake_db) for _ in range(4)]
    ids = [r["id"] for r in rows]
    r = client.post("/api/v1/collections/bulk-status", headers=headers("member-token"), json={"ids": ids, "status": "received"})
    assert r.status_code == 200, r.text
    assert r.json() == {"done": ids, "failed": []}
    # Collected ones go one by one in list order, so receipt numbers follow the list.
    assert [c[1]["p_collection"] for c in fake_db.rpc_calls if c[0] == "update_collection"] == ids
    assert all(row["status"] == "received" for row in rows)


def test_chandha_bulk_only_this_festival(client, fake_db):
    stranger = str(uuid.uuid4())
    r = client.post("/api/v1/collections/bulk-status", headers=headers("member-token"), json={"ids": [stranger], "status": "pending"})
    assert r.json() == {"done": [], "failed": [{"id": stranger, "error": "Chandha not found"}]}
    assert not [c for c in fake_db.rpc_calls if c[0] == "update_collection"]


def test_chandha_bulk_limits(client):
    h = headers("member-token")
    too_many = [str(uuid.uuid4()) for _ in range(201)]
    assert client.post("/api/v1/collections/bulk-status", headers=h, json={"ids": too_many, "status": "pending"}).status_code == 422
    assert client.post("/api/v1/collections/bulk-status", headers=h, json={"ids": [], "status": "pending"}).status_code == 422
    assert client.post("/api/v1/collections/bulk-status", json={"ids": [str(uuid.uuid4())], "status": "pending"}).status_code == 401


# ---------------------------------------------------------------- after the response
def test_deferred_job_runs_after_response_and_failures_are_ignored():
    events = []
    mini = FastAPI()
    mini.add_middleware(background.RunDeferred)

    @mini.get("/x")
    async def x():
        async def job():
            await asyncio.sleep(0)
            events.append("job")

        async def broken():
            raise RuntimeError("boom")

        assert background.defer(broken)
        assert background.defer(job)
        events.append("handler")
        return {"ok": True}

    with TestClient(mini) as c:
        assert c.get("/x").json() == {"ok": True}
    assert events == ["handler", "job"]


def test_defer_outside_a_request_says_no():
    async def job():
        return None

    assert background.defer(job) is False
