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


def test_member_cannot_pay(client, fake_db):
    expense = _expense(client, fake_db).json()
    response = client.post(f"/api/v1/expenses/{expense['id']}/pay", headers=headers("member-token"), json={"payment_mode": "cash"})
    assert response.status_code == 403


def test_member_cannot_create_category(client):
    response = client.post("/api/v1/expenses/categories", headers=headers("member-token"), json={"name": "Flowers"})
    assert response.status_code == 403
