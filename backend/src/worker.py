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

from workers import WorkerEntrypoint, asgi

ENV_KEYS = (
    "ENVIRONMENT",
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "CORS_ORIGINS",
    "CLOUDINARY_URL",
    "MAX_UPLOAD_BYTES",
)

_app = None


def _load_app(env):
    global _app
    if _app is None:
        for key in ENV_KEYS:
            value = getattr(env, key, None)
            if value is not None:
                os.environ[key] = str(value)
        from app.main import app

        _app = app
    return _app


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        app = _load_app(self.env)
        return await asgi.fetch(app, request, self.env, self.ctx)
