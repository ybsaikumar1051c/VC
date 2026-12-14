from decimal import Decimal

import pytest

from app.services.ledger_service import compute_balance, reversal_of
from app.utils.currency import format_inr, paise_to_rupees, rupees_to_paise, validate_paise
from app.utils.reference import make_reference
from tests.conftest import headers


# ---------------------------------------------------------------- money
@pytest.mark.parametrize(
    "rupees,paise",
    [("0.1", 10), ("0.29", 29), ("1.005", 101), (501, 50100), ("100000.50", 10000050), (Decimal("19.99"), 1999)],
)
def test_rupees_to_paise_exact(rupees, paise):
    assert rupees_to_paise(rupees) == paise


def test_float_rounding_is_safe():
    # 0.1 + 0.2 != 0.3 in floats; paise math must still be exact
    assert rupees_to_paise(0.1) + rupees_to_paise(0.2) == rupees_to_paise("0.3")


def test_paise_to_rupees():
    assert paise_to_rupees(12345) == Decimal("123.45")


@pytest.mark.parametrize(
    "paise,text",
    [(0, "₹0.00"), (5, "₹0.05"), (100000, "₹1,000.00"), (12345678, "₹1,23,456.78"), (1000000000, "₹1,00,00,000.00"), (-50000, "-₹500.00")],
)
def test_format_inr_indian_grouping(paise, text):
    assert format_inr(paise) == text


@pytest.mark.parametrize("bad", [0, -1, True, 10**12])
def test_validate_paise_rejects(bad):
    with pytest.raises(ValueError):
        validate_paise(bad)


# ---------------------------------------------------------------- references
def test_reference_is_deterministic_per_key():
    assert make_reference("collection", "abc") == make_reference("collection", "abc")
    assert make_reference("collection", "abc") != make_reference("collection", "abd")
    assert make_reference("collection", "abc") != make_reference("expense", "abc")


def test_random_references_are_unique():
    refs = {make_reference("expense") for _ in range(500)}
    assert len(refs) == 500
    assert all(r.startswith("EX-") and len(r) == 13 for r in refs)


# ---------------------------------------------------------------- balance
def test_balance_is_credits_minus_debits():
    entries = [
        {"direction": "credit", "amount_paise": 100000},
        {"direction": "credit", "amount_paise": 50050},
        {"direction": "debit", "amount_paise": 30000},
    ]
    assert compute_balance(entries) == {"credits_paise": 150050, "debits_paise": 30000, "balance_paise": 120050, "entry_count": 3}


def test_reversal_nets_to_zero():
    original = {"id": "tx-1", "direction": "credit", "amount_paise": 25000, "source_id": "col-1"}
    rev = reversal_of(original)
    assert rev["direction"] == "debit" and rev["reference"] == "REV:tx-1" and rev["reversal_of"] == "tx-1"
    assert compute_balance([original, rev])["balance_paise"] == 0


def test_ledger_rejects_non_positive_amounts():
    with pytest.raises(ValueError):
        compute_balance([{"direction": "credit", "amount_paise": -10}])


# ---------------------------------------------------------------- reversal endpoint
def test_member_cannot_reverse(client):
    response = client.post(
        "/api/v1/transactions/11111111-2222-3333-4444-555555555555/reverse", headers=headers("member-token"), json={"reason": "typo"}
    )
    assert response.status_code == 403


def test_treasurer_reverse_calls_rpc(client, fake_db):
    fake_db.rpc_results["reverse_transaction"] = {"id": "rev", "direction": "debit"}
    tx_id = "11111111-2222-3333-4444-555555555555"
    response = client.post(f"/api/v1/transactions/{tx_id}/reverse", headers=headers("treasurer-token"), json={"reason": "Wrong amount"})
    assert response.status_code == 200
    assert fake_db.rpc_calls == [("reverse_transaction", {"p_transaction": tx_id, "p_reason": "Wrong amount"})]


def test_reverse_requires_reason(client):
    response = client.post(
        "/api/v1/transactions/11111111-2222-3333-4444-555555555555/reverse", headers=headers("treasurer-token"), json={"reason": ""}
    )
    assert response.status_code == 422
