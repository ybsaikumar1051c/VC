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
