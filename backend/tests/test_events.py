"""Events & reminders, sponsors, donor history, earlier years and balance carry-forward."""

from tests.conftest import FESTIVAL_ID, headers

DONOR_ID = "33333333-3333-3333-3333-333333333333"


def test_admin_adds_event_and_member_reads_it(client, fake_db):
    body = {"title": "Ganesh pratishtapana", "kind": "pooja", "event_date": "2026-09-14", "start_time": "06:30", "remind_days_before": 2}
    res = client.post("/api/v1/events", headers=headers(), json=body)
    assert res.status_code == 201, res.text
    row = res.json()
    assert row["festival_id"] == FESTIVAL_ID and row["event_date"] == "2026-09-14" and row["start_time"] == "06:30:00"
    listed = client.get("/api/v1/events", headers=headers("member-token"))
    assert listed.status_code == 200 and [e["title"] for e in listed.json()] == ["Ganesh pratishtapana"]


def test_only_settings_managers_edit_events(client, fake_db):
    body = {"title": "Committee meeting", "event_date": "2026-08-20"}
    assert client.post("/api/v1/events", headers=headers("treasurer-token"), json=body).status_code == 403
    assert client.post("/api/v1/events", headers=headers(), json={**body, "kind": "party"}).status_code == 422
    assert client.post("/api/v1/events", headers=headers(), json={**body, "remind_days_before": 90}).status_code == 422


def test_event_marked_done_or_404(client, fake_db):
    event = client.post("/api/v1/events", headers=headers(), json={"title": "Procession", "event_date": "2026-09-24"}).json()
    res = client.patch(f"/api/v1/events/{event['id']}", headers=headers(), json={"status": "done"})
    assert res.status_code == 200 and res.json()["status"] == "done"
    missing = client.patch("/api/v1/events/44444444-4444-4444-4444-444444444444", headers=headers(), json={"status": "done"})
    assert missing.status_code == 404


def test_events_scope_is_validated(client):
    assert client.get("/api/v1/events?scope=upcoming", headers=headers()).status_code == 200
    assert client.get("/api/v1/events?scope=later", headers=headers()).status_code == 422


def test_sponsors_create_update_and_permissions(client, fake_db):
    body = {"sponsor_name": "Sri Sai Traders", "item": "Lighting", "kind": "cash", "value_paise": 1500000}
    res = client.post("/api/v1/sponsors", headers=headers("member-token"), json=body)
    assert res.status_code == 201, res.text  # members have donors.manage
    sponsor = res.json()
    assert sponsor["status"] == "pledged" and sponsor["festival_id"] == FESTIVAL_ID
    done = client.patch(f"/api/v1/sponsors/{sponsor['id']}", headers=headers(), json={"status": "fulfilled"})
    assert done.status_code == 200 and done.json()["status"] == "fulfilled"
    assert client.post("/api/v1/sponsors", headers=headers(), json={**body, "value_paise": -1}).status_code == 422
    assert client.post("/api/v1/sponsors", headers=headers(), json={**body, "donor_id": "nope"}).status_code in (400, 422)
    assert [s["item"] for s in client.get("/api/v1/sponsors?status=fulfilled", headers=headers()).json()] == ["Lighting"]


def test_donor_history_checks_festival(client, fake_db):
    fake_db.rpc_results["donor_history"] = {"donor": {"id": DONOR_ID}, "years": [{"year": 2026}, {"year": 2025}]}
    assert client.get(f"/api/v1/donors/{DONOR_ID}/history", headers=headers()).status_code == 404
    fake_db.tables["donors"] = [{"id": DONOR_ID, "festival_id": FESTIVAL_ID, "full_name": "Ramesh"}]
    res = client.get(f"/api/v1/donors/{DONOR_ID}/history", headers=headers("member-token"))
    assert res.status_code == 200 and len(res.json()["years"]) == 2
    assert fake_db.rpc_calls[-1] == ("donor_history", {"p_donor": DONOR_ID})


def test_next_year_carries_events_and_sponsors(client, fake_db):
    body = {"name": "Vinayaka Chavithi 2027", "year": 2027, "start_date": "2027-07-01", "end_date": "2027-09-30", "copy_sponsors": False}
    assert client.post("/api/v1/settings/festival/next", headers=headers(), json=body).status_code == 201
    _, args = fake_db.rpc_calls[-1]
    assert args["p_copy_events"] is True and args["p_copy_sponsors"] is False


def test_add_earlier_year(client, fake_db):
    body = {"name": "Vinayaka Chavithi 2024", "year": 2024, "start_date": "2024-07-01", "end_date": "2024-09-30"}
    assert client.post("/api/v1/settings/festival/previous", headers=headers("treasurer-token"), json=body).status_code == 403
    res = client.post("/api/v1/settings/festival/previous", headers=headers(), json=body)
    assert res.status_code == 201, res.text
    name, args = fake_db.rpc_calls[-1]
    assert name == "add_previous_festival" and args["p_before"] == FESTIVAL_ID and args["p_copy_donors"] is True


def test_carry_forward_balance(client, fake_db):
    fake_db.rpc_results["carry_forward_balance"] = 10246300
    res = client.post("/api/v1/settings/festival/carry-forward", headers=headers())
    assert res.status_code == 200 and res.json() == {"carried_paise": 10246300}
    assert client.post("/api/v1/settings/festival/carry-forward", headers=headers("member-token")).status_code == 403


def test_remove_opening_balance(client, fake_db):
    fake_db.rpc_results["remove_opening_balance"] = 250500
    res = client.post("/api/v1/settings/festival/carry-forward/remove", headers=headers())
    assert res.status_code == 200 and res.json() == {"removed_paise": 250500}
    assert fake_db.rpc_calls[-1] == ("remove_opening_balance", {"p_festival": FESTIVAL_ID})
    assert client.post("/api/v1/settings/festival/carry-forward/remove", headers=headers("member-token")).status_code == 403


def test_unlink_previous_year(client, fake_db):
    assert client.post("/api/v1/settings/festival/unlink-previous", headers=headers("treasurer-token")).status_code == 403
    assert client.post("/api/v1/settings/festival/unlink-previous", headers=headers()).status_code == 200
    assert fake_db.rpc_calls[-1] == ("unlink_previous_festival", {"p_festival": FESTIVAL_ID})
