"""Cloudflare Python Workers entry point.

Wrangler bindings (vars + secrets) are copied into ``os.environ`` on the
first request, then the FastAPI app is imported and served through the
Workers ASGI bridge.

    uv run pywrangler dev      # local, on Cloudflare's runtime
    uv run pywrangler deploy   # publish

Packages come from pyproject.toml. If the Workers runtime ever proves
unsuitable, run ``uvicorn app.main:app`` on a conventional host instead
(see docs/DEPLOYMENT.md).
"""

import os

from fastapi.middleware.cors import CORSMiddleware
from workers import WorkerEntrypoint, asgi

# Imported at module level on purpose: Cloudflare snapshots the Worker after
# top-level code runs, so FastAPI/pydantic setup costs no per-request CPU.
# Secrets are not available yet at this point; they are applied on the first
# request below.
from app.core.config import get_settings
from app.main import app

ENV_KEYS = (
    "ENVIRONMENT",
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "CORS_ORIGINS",
    "CLOUDINARY_URL",
    "MAX_UPLOAD_BYTES",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
)

_configured = False


def _configure(env):
    """Copy bindings into os.environ and apply them to the prebuilt app."""
    global _configured
    if _configured:
        return
    for key in ENV_KEYS:
        value = getattr(env, key, None)
        if value is not None:
            os.environ[key] = str(value)
    get_settings.cache_clear()
    settings = get_settings()
    for middleware in app.user_middleware:
        if middleware.cls is CORSMiddleware:
            middleware.kwargs["allow_origins"] = settings.cors_origins
    app.middleware_stack = None  # rebuilt with the new CORS origins
    _configured = True


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        _configure(self.env)
        return await asgi.fetch(app, request, self.env, self.ctx)
