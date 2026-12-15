from tests.conftest import headers


def _create_auction(client, token="admin-token"):
    return client.post(
        "/api/v1/auctions", headers=headers(token), json={"item_name": "Ganesh Laddu", "base_price_paise": 100000}
    )


def test_member_cannot_create_auction(client):
    assert _create_auction(client, "member-token").status_code == 403


def test_create_auction_and_bid(client, fake_db):
    auction = _create_auction(client).json()
    assert auction["status"] == "open"
    response = client.post(
        f"/api/v1/auctions/{auction['id']}/bids",
        headers=headers("member-token"),
        json={"bidder_name": "Srinivas Rao", "amount_paise": 150000},
    )
    assert response.status_code == 201, response.text
    assert response.json()["bid_count"] == 1
    assert fake_db.tables["auction_bids"][0]["amount_paise"] == 150000


def test_bid_amount_validation(client):
    auction = _create_auction(client).json()
    response = client.post(
        f"/api/v1/auctions/{auction['id']}/bids", headers=headers(), json={"bidder_name": "X", "amount_paise": -5}
    )
    assert response.status_code == 422


def test_close_and_payment_use_rpcs(client, fake_db):
    auction = _create_auction(client).json()
    assert client.post(f"/api/v1/auctions/{auction['id']}/close", headers=headers("treasurer-token")).status_code == 200
    paid = client.post(
        f"/api/v1/auctions/{auction['id']}/payment", headers=headers("treasurer-token"), json={"payment_mode": "upi"}
    )
    assert paid.status_code == 200
    assert [c[0] for c in fake_db.rpc_calls] == ["close_auction", "record_auction_payment"]
    assert fake_db.rpc_calls[1][1]["p_payment_mode"] == "upi"


def test_member_cannot_record_payment(client):
    auction = _create_auction(client).json()
    response = client.post(f"/api/v1/auctions/{auction['id']}/payment", headers=headers("member-token"), json={"payment_mode": "cash"})
    assert response.status_code == 403


def test_invalid_payment_mode(client):
    auction = _create_auction(client).json()
    response = client.post(f"/api/v1/auctions/{auction['id']}/payment", headers=headers(), json={"payment_mode": "bitcoin"})
    assert response.status_code == 422


def test_bid_links_only_a_donor_of_this_festival(client, fake_db):
    import uuid

    from tests.conftest import FESTIVAL_ID

    auction = _create_auction(client).json()
    mine = {"id": str(uuid.uuid4()), "festival_id": FESTIVAL_ID, "full_name": "Srinivas Rao", "phone": "9848012345"}
    other = {"id": str(uuid.uuid4()), "festival_id": str(uuid.uuid4()), "full_name": "Someone Else"}
    fake_db.tables.setdefault("donors", []).extend([mine, other])
    url = f"/api/v1/auctions/{auction['id']}/bids"
    bad = client.post(url, headers=headers("member-token"), json={"bidder_name": "Someone Else", "amount_paise": 150000, "donor_id": other["id"]})
    assert bad.status_code == 422
    ok = client.post(
        url,
        headers=headers("member-token"),
        json={"bidder_name": "Srinivas Rao", "amount_paise": 150000, "donor_id": mine["id"], "bidder_phone": mine["phone"]},
    )
    assert ok.status_code == 201, ok.text
    assert fake_db.tables["auction_bids"][-1]["donor_id"] == mine["id"]


def test_carry_forward_with_interest(client, fake_db):
    auction = _create_auction(client).json()
    res = client.post(f"/api/v1/auctions/{auction['id']}/carry-forward", headers=headers(), json={"interest_pct": 12.5})
    assert res.status_code == 200, res.text
    assert fake_db.rpc_calls[-1] == ("carry_forward_auction", {"p_auction": auction["id"], "p_interest_pct": 12.5})
    assert res.json()["carried_to"] is None and res.json()["carried_from"] is None
    undo = client.post(f"/api/v1/auctions/{auction['id']}/carry-forward/undo", headers=headers())
    assert undo.status_code == 200
    assert fake_db.rpc_calls[-1] == ("undo_carry_forward", {"p_auction": auction["id"]})


def test_carry_forward_rules(client):
    auction = _create_auction(client).json()
    url = f"/api/v1/auctions/{auction['id']}/carry-forward"
    assert client.post(url, headers=headers("member-token"), json={"interest_pct": 5}).status_code == 403
    assert client.post(url, headers=headers(), json={"interest_pct": 101}).status_code == 422
    assert client.post(url, headers=headers(), json={"interest_pct": -1}).status_code == 422


def test_update_auction_status_and_amount(client, fake_db):
    auction = _create_auction(client).json()
    url = f"/api/v1/auctions/{auction['id']}"
    res = client.patch(url, headers=headers(), json={"status": "paid", "payment_mode": "cash", "amount_paise": 250000})
    assert res.status_code == 200, res.text
    assert fake_db.rpc_calls[-1] == (
        "update_auction",
        {"p_auction": auction["id"], "p_status": "paid", "p_amount_paise": 250000, "p_payment_mode": "cash", "p_reason": None},
    )


def test_update_auction_rules(client):
    auction = _create_auction(client).json()
    url = f"/api/v1/auctions/{auction['id']}"
    assert client.patch(url, headers=headers("member-token"), json={"status": "closed"}).status_code == 403
    assert client.patch(url, headers=headers(), json={}).status_code == 422
    assert client.patch(url, headers=headers(), json={"status": "carried_forward"}).status_code == 422
    assert client.patch(url, headers=headers(), json={"amount_paise": 0}).status_code == 422
