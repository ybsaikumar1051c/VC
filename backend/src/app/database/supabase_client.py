"""Minimal async Supabase client built on httpx.

Talks directly to PostgREST (``/rest/v1``) and GoTrue (``/auth/v1``). We avoid
supabase-py so the backend stays small and runs on Cloudflare Python Workers.

Every data call forwards the *user's* access token, so Row Level Security and
``auth.uid()`` (used by audit logs) apply. The service-role key is used only
for admin actions such as inviting a member.
"""

from __future__ import annotations

from typing import Any, Mapping

import httpx

from app.core.config import Settings
from app.core.exceptions import UpstreamError, error_from_postgrest

Params = Mapping[str, str | int]


class SupabaseClient:
    def __init__(self, settings: Settings, http: httpx.AsyncClient):
        self.settings = settings
        self.http = http
        self.rest_url = f"{settings.supabase_url}/rest/v1"
        self.auth_url = f"{settings.supabase_url}/auth/v1"

    # ------------------------------------------------------------------ helpers
    def _headers(self, token: str | None, *, service: bool = False, extra: Mapping[str, str] | None = None) -> dict[str, str]:
        key = self.settings.supabase_service_role_key if service else self.settings.supabase_anon_key
        headers = {"apikey": key, "Content-Type": "application/json"}
        # New-style keys (sb_publishable_… / sb_secret_…) are not JWTs and must not be
        # sent as a Bearer token; Supabase reads them from the apikey header alone.
        bearer = key if service else token
        if bearer and not bearer.startswith("sb_"):
            headers["Authorization"] = f"Bearer {bearer}"
        if extra:
            headers.update(extra)
        return headers

    async def _request(self, method: str, url: str, *, headers: dict[str, str], params: Params | None = None, json: Any = None) -> httpx.Response:
        try:
            response = await self.http.request(method, url, headers=headers, params=params, json=json)
        except httpx.HTTPError as exc:  # network failure
            raise UpstreamError(f"Could not reach the database: {exc}") from exc
        if response.status_code >= 400:
            try:
                payload = response.json()
            except ValueError:
                payload = {"message": response.text}
            raise error_from_postgrest(response.status_code, payload if isinstance(payload, dict) else {"message": str(payload)})
        return response

    # ------------------------------------------------------------------ PostgREST
    async def select(
        self,
        table: str,
        token: str,
        params: Params | None = None,
        *,
        count: bool = False,
        offset: int | None = None,
        limit: int | None = None,
    ) -> tuple[list[dict[str, Any]], int | None]:
        extra: dict[str, str] = {}
        if count:
            extra["Prefer"] = "count=exact"
        if limit is not None:
            start = offset or 0
            extra["Range-Unit"] = "items"
            extra["Range"] = f"{start}-{start + limit - 1}"
        response = await self._request("GET", f"{self.rest_url}/{table}", headers=self._headers(token, extra=extra), params=params)
        total = None
        if count:
            content_range = response.headers.get("content-range", "")
            if "/" in content_range:
                tail = content_range.split("/")[-1]
                total = int(tail) if tail.isdigit() else None
        return response.json(), total

    async def select_one(self, table: str, token: str, params: Params) -> dict[str, Any] | None:
        rows, _ = await self.select(table, token, {**params, "limit": 1})
        return rows[0] if rows else None

    async def insert(self, table: str, token: str, data: dict[str, Any] | list[dict[str, Any]], *, select: str = "*") -> list[dict[str, Any]]:
        response = await self._request(
            "POST",
            f"{self.rest_url}/{table}",
            headers=self._headers(token, extra={"Prefer": "return=representation"}),
            params={"select": select},
            json=data,
        )
        return response.json()

    async def update(self, table: str, token: str, match: Params, data: dict[str, Any]) -> list[dict[str, Any]]:
        response = await self._request(
            "PATCH",
            f"{self.rest_url}/{table}",
            headers=self._headers(token, extra={"Prefer": "return=representation"}),
            params=match,
            json=data,
        )
        return response.json()

    async def delete(self, table: str, token: str, match: Params) -> list[dict[str, Any]]:
        """Delete matching rows (RLS decides what the user may delete); returns the deleted rows."""
        response = await self._request(
            "DELETE",
            f"{self.rest_url}/{table}",
            headers=self._headers(token, extra={"Prefer": "return=representation"}),
            params=match,
        )
        return response.json()

    async def rpc(self, function: str, token: str, args: dict[str, Any] | None = None) -> Any:
        response = await self._request(
            "POST", f"{self.rest_url}/rpc/{function}", headers=self._headers(token), json=args or {}
        )
        if not response.content:
            return None
        return response.json()

    # ------------------------------------------------------------------ GoTrue
    async def get_user(self, token: str) -> dict[str, Any]:
        response = await self._request("GET", f"{self.auth_url}/user", headers=self._headers(token))
        return response.json()

    async def invite_user(self, email: str, metadata: dict[str, Any], redirect_to: str | None = None) -> dict[str, Any]:
        body: dict[str, Any] = {"email": email, "data": metadata}
        params = {"redirect_to": redirect_to} if redirect_to else None
        response = await self._request(
            "POST", f"{self.auth_url}/invite", headers=self._headers(None, service=True), params=params, json=body
        )
        return response.json()

    async def send_password_reset(self, email: str, redirect_to: str | None = None) -> None:
        """Email a set-new-password link (for people who already have an account)."""
        params = {"redirect_to": redirect_to} if redirect_to else None
        await self._request("POST", f"{self.auth_url}/recover", headers=self._headers(None, service=True), params=params, json={"email": email})

    async def find_user_by_email(self, email: str) -> dict[str, Any] | None:
        """Look up an existing account by email (used before inviting).

        Uses the Auth admin API with the secret key: the database role behind
        that key has no table grants in this project, so a REST read of
        public.users is refused. ``filter`` is a substring search; the exact
        email is matched here.
        """
        email = email.strip().lower()
        response = await self._request(
            "GET",
            f"{self.auth_url}/admin/users",
            headers=self._headers(None, service=True),
            params={"filter": email, "per_page": 50},
        )
        data = response.json()
        users = data.get("users", []) if isinstance(data, dict) else data
        return next((u for u in users if (u.get("email") or "").lower() == email), None)
