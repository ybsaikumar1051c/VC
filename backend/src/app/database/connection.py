"""Per-request database client lifecycle.

A fresh ``httpx.AsyncClient`` is opened for each request and closed afterwards.
That is the safe choice on Cloudflare Workers, where I/O objects must not be
shared across requests, and it is cheap enough for a small committee app.
"""

from __future__ import annotations

from collections.abc import AsyncIterator

import httpx

from app.core.http import http_client

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.database.supabase_client import SupabaseClient


async def get_db() -> AsyncIterator[SupabaseClient]:
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise AppError("Backend is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY.", status_code=503, code="not_configured")
    async with http_client(timeout=httpx.Timeout(15.0, connect=5.0)) as http:
        yield SupabaseClient(settings, http)
