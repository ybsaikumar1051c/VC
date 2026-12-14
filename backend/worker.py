"""Cloudflare Python Workers entry point.

Wrangler bindings (vars + secrets) are copied into ``os.environ`` on the
first request, then the FastAPI app is imported and served through the ASGI
bridge. Run locally with ``npx wrangler dev``; deploy with ``npx wrangler deploy``.

Compatibility note: Workers have CPU-time limits and no long-lived server.
This API is stateless and uses only httpx + pydantic + PyJWT, which work on
Pyodide. Test database and Google Drive calls with ``wrangler dev`` before
production. If anything is incompatible, run ``uvicorn app.main:app`` on a
conventional host instead (see docs/DEPLOYMENT.md).
"""

import os

from workers import WorkerEntrypoint

ENV_KEYS = (
    "ENVIRONMENT",
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "CORS_ORIGINS",
    "GOOGLE_SERVICE_ACCOUNT_JSON",
    "GOOGLE_DRIVE_FOLDER_ID",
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
        import asgi

        app = _load_app(self.env)
        return await asgi.fetch(app, request.js_object, self.env)
