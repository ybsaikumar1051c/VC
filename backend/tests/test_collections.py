from tests.conftest import headers


def _new_collection(amount=50100, **extra):
    return {"amount_paise": amount, "payment_mode": "cash", "new_donor": {"full_name": "Ramesh Reddy", "area": "Main Street"}, **extra}


def test_create_collection_creates_donor_and_pending_record(client, fake_db):
    response = client.post("/api/v1/collections", headers=headers("member-token"), json=_new_collection())
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "pending"
    assert body["amount_paise"] == 50100
    assert body["reference"].startswith("CH-")
    assert len(fake_db.tables["donors"]) == 1
    assert fake_db.rpc_calls == []  # nothing posted to the ledger yet


def test_idempotency_key_prevents_duplicates(client, fake_db):
    h = headers("member-token", **{"Idempotency-Key": "form-123"})
    first = client.post("/api/v1/collections", headers=h, json=_new_collection())
    second = client.post("/api/v1/collections", headers=h, json=_new_collection())
    assert first.status_code == 201 and second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert len(fake_db.tables["collections"]) == 1


def test_amount_must_be_positive_integer_paise(client):
    for bad in (0, -100, 12.5, "abc"):
        response = client.post("/api/v1/collections", headers=headers(), json=_new_collection(amount=bad))
        assert response.status_code == 422, bad


def test_member_cannot_verify(client, fake_db):
    created = client.post("/api/v1/collections", headers=headers("member-token"), json=_new_collection()).json()
    response = client.post(f"/api/v1/collections/{created['id']}/verify", headers=headers("member-token"))
    assert response.status_code == 403
    assert fake_db.rpc_calls == []


def test_treasurer_verify_calls_ledger_rpc(client, fake_db):
    created = client.post("/api/v1/collections", headers=headers("member-token"), json=_new_collection()).json()
    response = client.post(f"/api/v1/collections/{created['id']}/verify", headers=headers("treasurer-token"))
    assert response.status_code == 200
    assert fake_db.rpc_calls == [("verify_collection", {"p_collection": created["id"]})]
    assert response.json()["status"] == "received"


def test_verify_now_only_for_verifiers(client, fake_db):
    client.post("/api/v1/collections", headers=headers("member-token"), json=_new_collection(verify_now=True))
    assert fake_db.rpc_calls == []
    client.post("/api/v1/collections", headers=headers("treasurer-token"), json=_new_collection(verify_now=True))
    assert [c[0] for c in fake_db.rpc_calls] == ["verify_collection"]


def test_reject_requires_reason(client):
    created = client.post("/api/v1/collections", headers=headers(), json=_new_collection()).json()
    response = client.post(f"/api/v1/collections/{created['id']}/reject", headers=headers(), json={"reason": ""})
    assert response.status_code == 422


def test_invalid_uuid_rejected(client):
    response = client.get("/api/v1/collections/not-a-uuid", headers=headers())
    assert response.status_code == 422


def test_empty_filters_are_ignored(client):
    """The "All" tab sends blank filters; they must not fail validation."""
    res = client.get("/api/v1/collections?status=&payment_mode=&search=", headers=headers())
    assert res.status_code == 200, res.text


def test_page_size_up_to_1000(client):
    assert client.get("/api/v1/collections?page_size=1000", headers=headers()).status_code == 200
    assert client.get("/api/v1/collections?page_size=1001", headers=headers()).status_code == 422
