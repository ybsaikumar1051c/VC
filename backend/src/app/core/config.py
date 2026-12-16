"""Application settings, read from environment variables.

Plain pydantic (no pydantic-settings) keeps the dependency list small, which
matters on Cloudflare Python Workers. ``worker.py`` copies the Worker's
bindings into ``os.environ`` before this module is imported.
"""

from __future__ import annotations

import os
from functools import lru_cache

from pydantic import BaseModel, Field


def _load_dotenv() -> None:
    """Load backend/.env for local development (no extra dependency).

    Existing environment variables win. Silently skipped when the file does
    not exist (e.g. on Cloudflare Workers).
    """
    # backend/.env (this file is backend/src/app/core/config.py)
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), ".env")
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    except OSError:
        pass


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


class Settings(BaseModel):
    app_name: str = "Chanda Book API"
    environment: str = Field(default="development")
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    # Cloudinary storage for bills and photos:
    # cloudinary://<api_key>:<api_secret>@<cloud_name>
    cloudinary_url: str = ""
    max_upload_bytes: int = 10 * 1024 * 1024
    auth_cache_seconds: int = 60
    # Web Push (VAPID) keys, base64url: public = uncompressed P-256 point, private = scalar.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = ""

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def uploads_enabled(self) -> bool:
        return bool(self.cloudinary_url)

    @property
    def push_enabled(self) -> bool:
        return bool(self.vapid_public_key and self.vapid_private_key)


@lru_cache
def get_settings() -> Settings:
    _load_dotenv()
    origins = [o.strip() for o in _env("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
    return Settings(
        environment=_env("ENVIRONMENT", "development"),
        supabase_url=_env("SUPABASE_URL").rstrip("/"),
        supabase_anon_key=_env("SUPABASE_ANON_KEY"),
        supabase_service_role_key=_env("SUPABASE_SERVICE_ROLE_KEY"),
        cors_origins=origins,
        cloudinary_url=_env("CLOUDINARY_URL"),
        max_upload_bytes=int(_env("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024))),
        vapid_public_key=_env("VAPID_PUBLIC_KEY"),
        vapid_private_key=_env("VAPID_PRIVATE_KEY"),
        # Who runs the push sender (RFC 8292 asks for a contact): the website's address.
        vapid_subject=_env("VAPID_SUBJECT") or (origins[0] if origins else "https://localhost"),
    )
