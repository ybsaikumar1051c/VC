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
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env")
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
    app_name: str = "Vinayaka Finance API"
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
    # WhatsApp Business Cloud API (automatic sending). Server-only secrets.
    whatsapp_phone_number_id: str = ""
    whatsapp_access_token: str = ""
    whatsapp_business_account_id: str = ""
    whatsapp_api_version: str = "v23.0"
    whatsapp_verify_token: str = ""
    whatsapp_app_secret: str = ""

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def uploads_enabled(self) -> bool:
        return bool(self.cloudinary_url)

    @property
    def whatsapp_enabled(self) -> bool:
        return bool(self.whatsapp_phone_number_id and self.whatsapp_access_token)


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
        whatsapp_phone_number_id=_env("WHATSAPP_PHONE_NUMBER_ID"),
        whatsapp_access_token=_env("WHATSAPP_ACCESS_TOKEN"),
        whatsapp_business_account_id=_env("WHATSAPP_BUSINESS_ACCOUNT_ID"),
        whatsapp_api_version=_env("WHATSAPP_API_VERSION", "v23.0") or "v23.0",
        whatsapp_verify_token=_env("WHATSAPP_VERIFY_TOKEN"),
        whatsapp_app_secret=_env("WHATSAPP_APP_SECRET"),
    )
