import uuid

from tests.conftest import FESTIVAL_ID, headers


def _category(fake_db):
    cat = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "name": "Lighting", "color": "#2563eb"}
    fake_db.tables.setdefault("expense_categories", []).append(cat)
    return cat


def _expense(client, fake_db, token="member-token", **extra):
    payload = {"category_id": _category(fake_db)["id"], "title": "LED lights", "vendor": "Bright", "amount_paise": 1800000, **extra}
    return client.post("/api/v1/expenses", headers=headers(token), json=payload)


def test_member_can_submit_expense(client, fake_db):
    response = _expense(client, fake_db)
    assert response.status_code == 201, response.text
    assert response.json()["status"] == "pending"
    assert response.json()["reference"].startswith("EX-")


def test_title_required(client, fake_db):
    assert _expense(client, fake_db, title="").status_code == 422


def test_member_cannot_approve(client, fake_db):
    expense = _expense(client, fake_db).json()
    response = client.post(f"/api/v1/expenses/{expense['id']}/decision", headers=headers("member-token"), json={"decision": "approved"})
    assert response.status_code == 403


def test_reject_needs_remarks(client, fake_db):
    expense = _expense(client, fake_db).json()
    response = client.post(f"/api/v1/expenses/{expense['id']}/decision", headers=headers("treasurer-token"), json={"decision": "rejected"})
    assert response.status_code == 422


def test_approve_then_pay(client, fake_db):
    expense = _expense(client, fake_db).json()
    approve = client.post(
        f"/api/v1/expenses/{expense['id']}/decision", headers=headers("treasurer-token"), json={"decision": "approved", "remarks": "ok"}
    )
    assert approve.status_code == 200
    pay = client.post(
        f"/api/v1/expenses/{expense['id']}/pay",
        headers=headers("treasurer-token"),
        json={"payment_mode": "bank_transfer", "payment_reference": "NEFT-1"},
    )
    assert pay.status_code == 200
    assert [c[0] for c in fake_db.rpc_calls] == ["decide_expense", "pay_expense"]


def test_pay_with_paid_on_date(client, fake_db):
    expense = _expense(client, fake_db).json()
    client.post(f"/api/v1/expenses/{expense['id']}/decision", headers=headers("treasurer-token"), json={"decision": "approved"})
    pay = client.post(
        f"/api/v1/expenses/{expense['id']}/pay", headers=headers("treasurer-token"), json={"payment_mode": "cash", "paid_on": "2025-09-15"}
    )
    assert pay.status_code == 200
    assert fake_db.rpc_calls[-1] == (
        "pay_expense",
        {"p_expense": expense["id"], "p_payment_mode": "cash", "p_payment_reference": None, "p_paid_on": "2025-09-15"},
    )


def test_pay_without_date_does_not_send_one(client, fake_db):
    expense = _expense(client, fake_db).json()
    client.post(f"/api/v1/expenses/{expense['id']}/decision", headers=headers("treasurer-token"), json={"decision": "approved"})
    client.post(f"/api/v1/expenses/{expense['id']}/pay", headers=headers("treasurer-token"), json={"payment_mode": "cash"})
    assert "p_paid_on" not in fake_db.rpc_calls[-1][1]


def test_pay_future_date_rejected(client, fake_db):
    expense = _expense(client, fake_db).json()
    response = client.post(
        f"/api/v1/expenses/{expense['id']}/pay", headers=headers("treasurer-token"), json={"payment_mode": "cash", "paid_on": "2999-01-01"}
    )
    assert response.status_code == 422


def test_member_cannot_pay(client, fake_db):
    expense = _expense(client, fake_db).json()
    response = client.post(f"/api/v1/expenses/{expense['id']}/pay", headers=headers("member-token"), json={"payment_mode": "cash"})
    assert response.status_code == 403


def test_member_cannot_create_category(client):
    response = client.post("/api/v1/expenses/categories", headers=headers("member-token"), json={"name": "Flowers"})
    assert response.status_code == 403


def test_edit_expense_sends_only_changed_fields(client, fake_db):
    expense = _expense(client, fake_db).json()
    response = client.patch(
        f"/api/v1/expenses/{expense['id']}", headers=headers("member-token"), json={"amount_paise": 75000, "vendor": None}
    )
    assert response.status_code == 200
    assert fake_db.rpc_calls[-1] == (
        "update_expense",
        {"p_expense": expense["id"], "p_changes": {"amount_paise": 75000, "vendor": ""}},
    )


def test_edit_expense_validates(client, fake_db):
    expense = _expense(client, fake_db).json()
    url = f"/api/v1/expenses/{expense['id']}"
    assert client.patch(url, headers=headers(), json={}).status_code == 422
    assert client.patch(url, headers=headers(), json={"amount_paise": 0}).status_code == 422
    assert client.patch(url, headers=headers(), json={"title": "x"}).status_code == 422
    assert client.patch(url, headers=headers(), json={"expense_date": "2999-01-01"}).status_code == 422
    assert fake_db.rpc_calls == []


def test_reopen_and_reverse_permissions(client, fake_db):
    expense = _expense(client, fake_db).json()
    assert client.post(f"/api/v1/expenses/{expense['id']}/reopen", headers=headers("member-token"), json={}).status_code == 200
    assert fake_db.rpc_calls[-1][0] == "reopen_expense"
    url = f"/api/v1/expenses/{expense['id']}/reverse"
    assert client.post(url, headers=headers("member-token"), json={"reason": "Paid twice"}).status_code == 403
    assert client.post(url, headers=headers("treasurer-token"), json={"reason": ""}).status_code == 422
    assert client.post(url, headers=headers("treasurer-token"), json={"reason": "Paid twice"}).status_code == 200
    assert fake_db.rpc_calls[-1] == ("reverse_expense_payment", {"p_expense": expense["id"], "p_reason": "Paid twice"})
