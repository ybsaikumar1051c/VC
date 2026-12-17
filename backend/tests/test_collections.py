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


def test_verify_now_saves_as_collected(client, fake_db):
    created = client.post("/api/v1/collections", headers=headers("member-token"), json=_new_collection(verify_now=True)).json()
    assert fake_db.rpc_calls == [("update_collection", {"p_collection": created["id"], "p_status": "received"})]
    assert created["status"] == "received"


def test_member_can_change_status_and_amount(client, fake_db):
    created = client.post("/api/v1/collections", headers=headers("member-token"), json=_new_collection()).json()
    url = f"/api/v1/collections/{created['id']}"
    response = client.patch(url, headers=headers("member-token"), json={"status": "received", "amount_paise": 110100})
    assert response.status_code == 200
    assert response.json()["status"] == "received" and response.json()["amount_paise"] == 110100
    response = client.patch(url, headers=headers("member-token"), json={"status": "cancelled", "reason": "Duplicate"})
    assert response.json()["status"] == "rejected"
    assert fake_db.rpc_calls[-1] == (
        "update_collection",
        {"p_collection": created["id"], "p_status": "cancelled", "p_amount_paise": None, "p_reason": "Duplicate"},
    )


def test_update_collection_validates(client, fake_db):
    created = client.post("/api/v1/collections", headers=headers(), json=_new_collection()).json()
    url = f"/api/v1/collections/{created['id']}"
    assert client.patch(url, headers=headers(), json={}).status_code == 422
    assert client.patch(url, headers=headers(), json={"status": "verified"}).status_code == 422
    for bad in (0, -5, 10.5, "100"):
        assert client.patch(url, headers=headers(), json={"amount_paise": bad}).status_code == 422, bad
    assert fake_db.rpc_calls == []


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


def test_donor_official_name_saved_and_cleared(client, fake_db):
    created = client.post("/api/v1/donors", headers=headers(), json={"full_name": "y.bhaskar reddy", "official_name": "  Yerram Bhaskar Reddy "})
    assert created.status_code == 201, created.text
    assert created.json()["official_name"] == "Yerram Bhaskar Reddy"
    donor_id = created.json()["id"]
    cleared = client.patch(f"/api/v1/donors/{donor_id}", headers=headers(), json={"official_name": ""})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["official_name"] is None


def test_donor_official_name_length_limit(client):
    r = client.post("/api/v1/donors", headers=headers(), json={"full_name": "x", "official_name": "a" * 151})
    assert r.status_code == 422


def test_older_receipts_show_official_name(client, fake_db):
    import uuid

    from tests.conftest import FESTIVAL_ID

    with_name, without = str(uuid.uuid4()), str(uuid.uuid4())
    fake_db.tables["collections"] = [
        {"id": with_name, "festival_id": FESTIVAL_ID, "donor": {"official_name": "Yerram Bhaskar Reddy"}},
        {"id": without, "festival_id": FESTIVAL_ID, "donor": {"official_name": None}},
    ]
    fake_db.tables["receipts"] = [
        {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "source_type": "collection", "source_id": with_name, "donor_name": "y.bhaskar reddy", "issued_at": "2026-09-13"},
        {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "source_type": "collection", "source_id": without, "donor_name": "m.sekhar reddy", "issued_at": "2026-09-12"},
    ]
    items = client.get("/api/v1/collections/receipts", headers=headers()).json()["items"]
    assert sorted(r["donor_name"] for r in items) == ["Yerram Bhaskar Reddy", "m.sekhar reddy"]
