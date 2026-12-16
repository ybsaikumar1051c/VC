from tests.conftest import FESTIVAL_ID, OTHER_FESTIVAL_ID, headers


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_missing_token_is_401(client):
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthenticated"


def test_invalid_token_is_401(client):
    response = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer nope"})
    assert response.status_code == 401


def test_me_returns_memberships_with_expanded_admin_permissions(client):
    response = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer admin-token"})
    assert response.status_code == 200
    body = response.json()
    assert body["active_festival_id"] == FESTIVAL_ID
    perms = body["memberships"][0]["permissions"]
    assert "members.manage" in perms and "expenses.pay" in perms and "*" not in perms


def test_festival_header_required(client):
    response = client.get("/api/v1/dashboard", headers={"Authorization": "Bearer admin-token"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "festival_required"


def test_non_member_festival_is_forbidden(client):
    response = client.get("/api/v1/dashboard", headers=headers(festival=OTHER_FESTIVAL_ID))
    assert response.status_code == 403


def test_member_cannot_invite(client):
    response = client.post(
        "/api/v1/members", headers=headers("member-token"), json={"email": "x@example.com", "full_name": "X", "role_code": "member"}
    )
    assert response.status_code == 403


def test_admin_role_permissions_cannot_be_edited(client):
    response = client.patch("/api/v1/members/roles/admin", headers=headers(), json={"permissions": []})
    assert response.status_code == 422  # only treasurer/member are editable


def test_find_user_by_email_uses_auth_admin_and_matches_exactly():
    import asyncio

    import httpx

    from app.core.config import Settings
    from app.database.supabase_client import SupabaseClient

    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["filter"] = request.url.params.get("filter")
        seen["apikey"] = request.headers.get("apikey")
        return httpx.Response(200, json={"users": [
            {"id": "u-1", "email": "ravi.kumar@example.com"},
            {"id": "u-2", "email": "kumar@example.com"},
        ]})

    settings = Settings(supabase_url="https://x.supabase.co", supabase_anon_key="sb_publishable_a", supabase_service_role_key="sb_secret_b")

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            db = SupabaseClient(settings, http)
            found = await db.find_user_by_email(" Kumar@Example.com ")
            missing = await db.find_user_by_email("someone@example.com")
            return found, missing

    found, missing = asyncio.run(run())
    assert found["id"] == "u-2" and missing is None
    assert seen["path"] == "/auth/v1/admin/users" and seen["filter"] == "someone@example.com"
    assert seen["apikey"] == "sb_secret_b"
