"""Recurring festivals: starting next year, linking years, comparison, donor filters."""

from tests.conftest import FESTIVAL_ID, headers

NEXT_YEAR = {
    "name": "Vinayaka Chavithi 2027",
    "year": 2027,
    "start_date": "2027-07-01",
    "end_date": "2027-09-30",
    "copy_members": False,
}


def test_admin_starts_next_year_from_current_festival(client, fake_db):
    fake_db.rpc_results["start_next_festival"] = {"id": "new-festival", "name": NEXT_YEAR["name"]}
    res = client.post("/api/v1/settings/festival/next", headers=headers(), json=NEXT_YEAR)
    assert res.status_code == 201, res.text
    name, args = fake_db.rpc_calls[-1]
    assert name == "start_next_festival"
    assert args["p_from"] == FESTIVAL_ID
    assert args["p_copy_donors"] is True and args["p_carry_balance"] is True
    assert args["p_copy_members"] is False


def test_only_settings_managers_can_start_next_year(client, fake_db):
    for token in ("treasurer-token", "member-token"):
        res = client.post("/api/v1/settings/festival/next", headers=headers(token), json=NEXT_YEAR)
        assert res.status_code == 403, (token, res.text)
    assert not any(name == "start_next_festival" for name, _ in fake_db.rpc_calls)


def test_next_year_period_must_be_valid(client):
    bad = {**NEXT_YEAR, "end_date": "2027-06-01"}
    assert client.post("/api/v1/settings/festival/next", headers=headers(), json=bad).status_code == 422


def test_link_previous_requires_valid_id(client, fake_db):
    res = client.post("/api/v1/settings/festival/link-previous", headers=headers(), json={"previous_festival_id": "not-a-uuid"})
    assert res.status_code in (400, 422)
    ok = client.post(
        "/api/v1/settings/festival/link-previous",
        headers=headers(),
        json={"previous_festival_id": "22222222-2222-2222-2222-222222222222"},
    )
    assert ok.status_code == 200, ok.text
    assert fake_db.rpc_calls[-1] == (
        "link_previous_festival",
        {"p_festival": FESTIVAL_ID, "p_previous": "22222222-2222-2222-2222-222222222222"},
    )


def test_comparison_report(client, fake_db):
    fake_db.rpc_results["festival_comparison"] = [{"year": 2025}, {"year": 2026}]
    res = client.get("/api/v1/reports/comparison", headers=headers("member-token"))
    assert res.status_code == 200
    assert [y["year"] for y in res.json()] == [2025, 2026]


def test_donor_filters_given_and_not_given(client, fake_db):
    fake_db.tables["donor_summaries"] = [
        {"id": "d1", "festival_id": FESTIVAL_ID, "full_name": "Gave", "has_given": True, "total_paise": 50100},
        {"id": "d2", "festival_id": FESTIVAL_ID, "full_name": "Not yet", "has_given": False, "total_paise": 0, "previous_total_paise": 111600},
    ]
    not_given = client.get("/api/v1/donors?given=no", headers=headers()).json()
    assert [d["full_name"] for d in not_given["items"]] == ["Not yet"]
    given = client.get("/api/v1/donors?given=yes&sort=last_year", headers=headers()).json()
    assert [d["full_name"] for d in given["items"]] == ["Gave"]
    assert client.get("/api/v1/donors?given=maybe", headers=headers()).status_code == 422


def test_committee_name_saved_on_create_next_and_edit(client, fake_db):
    fake_db.tables["festivals"].append({"id": "first-festival", "name": "Vinayaka Chavithi 2026"})
    fake_db.rpc_results["create_festival"] = {"id": "first-festival", "name": "Vinayaka Chavithi 2026"}
    res = client.post(
        "/api/v1/settings/festivals",
        headers=headers(),
        json={"name": "Vinayaka Chavithi 2026", "year": 2026, "start_date": "2026-07-01", "end_date": "2026-09-30",
              "festival_date": "2026-09-14", "committee_name": "  Sri Vinayaka Yuvajana Sangham  "},
    )
    assert res.status_code == 201, res.text
    assert res.json()["committee_name"] == "Sri Vinayaka Yuvajana Sangham"
    assert fake_db.rpc_calls[-1][1]["p_festival_date"] == "2026-09-14"

    # Next year without the field: left to the database (carried from last year)
    fake_db.tables["festivals"].append({"id": "next-festival", "name": "Vinayaka Chavithi 2027"})
    fake_db.rpc_results["start_next_festival"] = {"id": "next-festival", "name": "Vinayaka Chavithi 2027"}
    client.post("/api/v1/settings/festival/next", headers=headers(), json=NEXT_YEAR)
    assert "committee_name" not in next(f for f in fake_db.tables["festivals"] if f["id"] == "next-festival")
    # ...or renamed in the form
    client.post("/api/v1/settings/festival/next", headers=headers(), json={**NEXT_YEAR, "committee_name": "New Sangham"})
    assert next(f for f in fake_db.tables["festivals"] if f["id"] == "next-festival")["committee_name"] == "New Sangham"

    # Edited later in Settings; blank clears it
    res = client.patch("/api/v1/settings/festival", headers=headers(), json={"committee_name": "Yuvajana Sangham"})
    assert res.status_code == 200 and res.json()["committee_name"] == "Yuvajana Sangham"
    res = client.patch("/api/v1/settings/festival", headers=headers(), json={"committee_name": "  "})
    assert res.json()["committee_name"] is None


def test_opening_balance_can_be_edited_by_settings_managers(client, fake_db):
    fake_db.rpc_results["set_opening_balance"] = 750000
    res = client.post("/api/v1/settings/festival/opening-balance", headers=headers(), json={"amount_paise": 750000})
    assert res.status_code == 200, res.text
    assert res.json() == {"opening_paise": 750000}
    assert fake_db.rpc_calls[-1] == ("set_opening_balance", {"p_festival": FESTIVAL_ID, "p_amount_paise": 750000})
    assert client.post("/api/v1/settings/festival/opening-balance", headers=headers(), json={"amount_paise": -1}).status_code == 422
    calls = len(fake_db.rpc_calls)
    res = client.post("/api/v1/settings/festival/opening-balance", headers=headers("treasurer-token"), json={"amount_paise": 1})
    assert res.status_code == 403 and len(fake_db.rpc_calls) == calls
