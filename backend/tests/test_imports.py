from datetime import date

import pytest

from app.services import import_service as svc
from tests.conftest import FESTIVAL_ID, headers


# ---------------------------------------------------------------- reading cells
@pytest.mark.parametrize(
    ("cell", "paise"),
    [("₹1,00,000/-", 10_000_000), ("Rs. 500", 50_000), ("1500.50", 150_050), (2500, 250_000), (2500.0, 250_000), ("1,001 rupees", 100_100)],
)
def test_amounts(cell, paise):
    assert svc.parse_amount(cell) == paise


@pytest.mark.parametrize("cell", ["", None, "abc", "0", "-5"])
def test_bad_amounts(cell):
    with pytest.raises(svc.CellError):
        svc.parse_amount(cell)


@pytest.mark.parametrize(
    ("cell", "expected"),
    [
        ("2025-09-14", date(2025, 9, 14)),
        ("2025-09-14T00:00:00.000Z", date(2025, 9, 14)),
        ("14-09-2025", date(2025, 9, 14)),
        ("14/9/25", date(2025, 9, 14)),
        ("05.08.2024", date(2024, 8, 5)),
        ("14 Sep 2025", date(2025, 9, 14)),
        ("14-September-2025", date(2025, 9, 14)),
        ("", None),
    ],
)
def test_dates(cell, expected):
    assert svc.parse_date(cell) == expected


def test_bad_date():
    with pytest.raises(svc.CellError):
        svc.parse_date("31-02-2025")
    with pytest.raises(svc.CellError):
        svc.parse_date("next week")


@pytest.mark.parametrize(("cell", "year"), [(2025, 2025), ("2025", 2025), (2025.0, 2025), ("2025-26", 2025), (None, None)])
def test_years(cell, year):
    assert svc.parse_year(cell) == year


@pytest.mark.parametrize(("cell", "mode"), [("Cash", "cash"), ("PhonePe", "upi"), ("Google Pay", "upi"), ("NEFT", "bank_transfer"), ("Cheque", "cheque"), (None, None)])
def test_modes(cell, mode):
    assert svc.parse_mode(cell) == mode


def test_phones():
    assert svc.clean_phone("+91 98480-00044") == ("9848000044", None)
    assert svc.clean_phone(9848000044.0) == ("9848000044", None)
    assert svc.clean_phone("098480 00044") == ("9848000044", None)
    phone, warning = svc.clean_phone("12")
    assert phone is None and "ignored" in warning


# ---------------------------------------------------------------- endpoint
def _rpc_echo(fake_db, statuses=None):
    """Make the fake import_records answer like the database: one result per row."""
    original = fake_db.rpc

    async def rpc(function, token, args=None):
        if function != "import_records":
            return await original(function, token, args)
        fake_db.rpc_calls.append((function, args))
        rows = []
        for i, r in enumerate(args["p_rows"], 1):
            status = (statuses or {}).get(i, "ok")
            rows.append({"row": i, "status": status, "year": r["year"] or 2026, "name": r.get("name") or r.get("title"),
                         "phone": r.get("phone"), "donor": "new", "amount_paise": r["amount_paise"], "id": "x"})
        return {"rows": rows, "festivals_created": [{"year": 2023, "name": "Vinayaka Chavithi 2023", "id": "y"}]}

    fake_db.rpc = rpc


def test_preview_cleans_cells_and_keeps_sheet_lines(client, fake_db):
    _rpc_echo(fake_db)
    body = {
        "kind": "chandha",
        "rows": [
            {"line": 2, "name": " Ravi  Kumar ", "phone": "+91 98480 11111", "amount": "₹1,116", "year": "2023", "payment_mode": "PhonePe"},
            {"line": 3, "name": "No Amount", "amount": ""},
            {"line": 4, "name": "Sita", "amount": 501, "date": "14-09-2025", "phone": "12"},
        ],
    }
    response = client.post("/api/v1/imports/preview", headers=headers(), json=body)
    assert response.status_code == 200, response.text
    data = response.json()

    function, args = fake_db.rpc_calls[-1]
    assert function == "import_records" and args["p_dry_run"] is True and args["p_festival"] == FESTIVAL_ID
    assert args["p_rows"][0] == {"amount_paise": 111600, "year": 2023, "date": None, "payment_mode": "upi", "notes": None,
                                 "name": "Ravi Kumar", "phone": "9848011111", "area": None}
    assert args["p_rows"][1]["year"] == 2025 and args["p_rows"][1]["date"] == "2025-09-14" and args["p_rows"][1]["phone"] is None

    assert [r["line"] for r in data["rows"]] == [2, 3, 4]
    assert data["rows"][1] == {"line": 3, "status": "error", "message": "Amount is missing", "name": "No Amount"}
    assert "ignored" in data["rows"][2]["message"]
    assert "id" not in data["rows"][0]  # preview rows were rolled back
    assert data["summary"]["ok"] == 2 and data["summary"]["error"] == 1
    assert data["summary"]["amount_paise"] == 111600 + 50100
    assert data["summary"]["years"] == {"2023": {"count": 1, "amount_paise": 111600}, "2025": {"count": 1, "amount_paise": 50100}}
    assert data["festivals_created"] == [{"year": 2023, "name": "Vinayaka Chavithi 2023"}]


def test_import_saves_and_reports_duplicates(client, fake_db):
    _rpc_echo(fake_db, statuses={2: "duplicate"})
    body = {"kind": "expense", "rows": [{"line": 2, "title": "Tent", "amount": "8000", "category": "Pandal"}, {"line": 3, "title": "Tent", "amount": "8000"}]}
    response = client.post("/api/v1/imports", headers=headers(), json=body)
    assert response.status_code == 200, response.text
    _, args = fake_db.rpc_calls[-1]
    assert args["p_dry_run"] is False and args["p_kind"] == "expense"
    assert args["p_rows"][0]["title"] == "Tent" and args["p_rows"][0]["category"] == "Pandal"
    data = response.json()
    assert data["summary"]["ok"] == 1 and data["summary"]["duplicate"] == 1
    assert data["rows"][0]["id"] == "x"


def test_future_date_is_an_error_before_the_database(client, fake_db):
    _rpc_echo(fake_db)
    body = {"kind": "chandha", "rows": [{"line": 2, "name": "Late", "amount": 100, "date": "01-01-2099"}]}
    data = client.post("/api/v1/imports/preview", headers=headers(), json=body).json()
    assert data["rows"][0]["status"] == "error" and "future" in data["rows"][0]["message"]
    assert not any(c[0] == "import_records" for c in fake_db.rpc_calls)


def test_only_settings_managers_can_import(client, fake_db):
    body = {"kind": "chandha", "rows": [{"line": 2, "name": "A", "amount": 100}]}
    assert client.post("/api/v1/imports/preview", headers=headers("treasurer-token"), json=body).status_code == 403
    assert client.post("/api/v1/imports", headers=headers("member-token"), json=body).status_code == 403


def test_row_limit(client, fake_db):
    body = {"kind": "chandha", "rows": [{"line": i + 2, "name": "A", "amount": 1} for i in range(2001)]}
    assert client.post("/api/v1/imports/preview", headers=headers(), json=body).status_code == 422


# ---------------------------------------------------------------- message templates (019)
def test_save_message_templates(client, fake_db):
    body = {"message_templates": {"thank_you": "  Thanks {name}\r\nfor {amount}  ", "upi_id": "", "signature": "Committee"}}
    response = client.patch("/api/v1/settings/festival", headers=headers(), json=body)
    assert response.status_code == 200, response.text
    saved = next(f for f in fake_db.tables["festivals"] if f["id"] == FESTIVAL_ID)["message_templates"]
    assert saved == {"thank_you": "Thanks {name}\nfor {amount}", "signature": "Committee"}  # blank = use default


def test_message_templates_validation(client):
    bad_key = client.patch("/api/v1/settings/festival", headers=headers(), json={"message_templates": {"spam": "x"}})
    assert bad_key.status_code == 422
    too_long = client.patch("/api/v1/settings/festival", headers=headers(), json={"message_templates": {"custom": "x" * 1501}})
    assert too_long.status_code == 422
    member = client.patch("/api/v1/settings/festival", headers=headers("member-token"), json={"message_templates": {"custom": "hi"}})
    assert member.status_code == 403
