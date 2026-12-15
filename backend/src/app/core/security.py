"""Authentication: validate the Supabase access token sent by the frontend.

The token is verified by asking Supabase Auth (``GET /auth/v1/user``). This
works with both legacy HS256 secrets and the newer asymmetric signing keys,
and lets revoked sessions fail immediately. Results are cached briefly per
token to avoid a round trip on every request.
"""

from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass

from fastapi import Depends, Header

from app.core.config import get_settings
from app.core.exceptions import AuthenticationError
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None
    token: str
    full_name: str | None = None


_cache: dict[str, tuple[float, CurrentUser]] = {}
_MAX_CACHE = 500


def _cache_key(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def extract_bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthenticationError("Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise AuthenticationError("Missing bearer token")
    return token


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: SupabaseClient = Depends(get_db),
) -> CurrentUser:
    token = extract_bearer(authorization)
    key = _cache_key(token)
    now = time.monotonic()
    cached = _cache.get(key)
    if cached and cached[0] > now:
        return cached[1]

    data = await db.get_user(token)
    if not data or not data.get("id"):
        raise AuthenticationError("Invalid session")
    meta = data.get("user_metadata") or {}
    user = CurrentUser(id=data["id"], email=data.get("email"), token=token, full_name=meta.get("full_name"))

    if len(_cache) >= _MAX_CACHE:
        _cache.clear()
    _cache[key] = (now + get_settings().auth_cache_seconds, user)
    return user
