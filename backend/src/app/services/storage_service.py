"""Cloudinary storage for bills and photos.

Plain HTTPS (no SDK), so it also runs on Cloudflare Python Workers.

Setup: copy the "API environment variable" from the Cloudinary console
(Dashboard -> API Keys) into backend/.env:

    CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>

Files are uploaded as type "private": there is no public link. Members see
them through the API (GET /uploads/{id}/file), which fetches a signed,
short-lived download URL. Folders: vinayaka-finance/<festival>/<type>/.
Images are stored as images; PDFs as "raw" files (free Cloudinary accounts
block PDF delivery through the image pipeline).

attachment.drive_file_id (the column name predates Cloudinary) holds
"cld:<resource_type>:<public_id>:<format>".
"""

from __future__ import annotations

import hashlib
import re
import time
import uuid
from dataclasses import dataclass
from urllib.parse import unquote, urlparse

import httpx

from app.core.http import http_client

from app.core.config import Settings
from app.core.exceptions import AppError, UpstreamError

API = "https://api.cloudinary.com/v1_1"
ROOT_FOLDER = "vinayaka-finance"
DELIVERY_TYPE = "private"

ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"}
ENTITY_FOLDER = {"expense": "expenses", "collection": "chandha", "auction": "auction", "festival": "festival"}


@dataclass
class Credentials:
    cloud_name: str
    api_key: str
    api_secret: str


@dataclass
class StoredFile:
    key: str
    name: str
    mime_type: str
    size_bytes: int


def credentials(settings: Settings) -> Credentials:
    url = settings.cloudinary_url
    if not url:
        raise AppError(
            "File uploads are not set up yet. Add CLOUDINARY_URL to the server settings (see docs/DEPLOYMENT.md).",
            status_code=503,
            code="not_configured",
        )
    parsed = urlparse(url)
    if parsed.scheme != "cloudinary" or not (parsed.username and parsed.password and parsed.hostname):
        raise AppError("CLOUDINARY_URL must look like cloudinary://<api_key>:<api_secret>@<cloud_name>", status_code=500, code="not_configured")
    return Credentials(cloud_name=parsed.hostname, api_key=unquote(parsed.username), api_secret=unquote(parsed.password))


def sign(params: dict[str, str | int], api_secret: str) -> str:
    """Cloudinary request signature: SHA-1 of the sorted params plus the secret."""
    to_sign = "&".join(f"{k}={params[k]}" for k in sorted(params) if params[k] not in (None, ""))
    return hashlib.sha1((to_sign + api_secret).encode()).hexdigest()


def validate_upload(settings: Settings, filename: str, mime_type: str, size: int) -> None:
    credentials(settings)
    if mime_type not in ALLOWED_MIME_TYPES:
        raise AppError("Only JPG, PNG, WEBP, HEIC images or PDF files are allowed.", status_code=415, code="unsupported_type")
    if size <= 0:
        raise AppError("The file is empty.")
    if size > settings.max_upload_bytes:
        raise AppError(f"File is too large (max {settings.max_upload_bytes // (1024 * 1024)} MB).", status_code=413, code="too_large")
    if not filename or len(filename) > 200:
        raise AppError("Invalid file name.")


def slug(value: str) -> str:
    value = re.sub(r"[^A-Za-z0-9]+", "-", value).strip("-").lower()
    return value[:60] or "festival"


def _timeout() -> httpx.Timeout:
    return httpx.Timeout(90.0, connect=10.0)


async def upload_file(
    settings: Settings, filename: str, mime_type: str, content: bytes, *, folder_path: list[str], context: str = ""
) -> StoredFile:
    validate_upload(settings, filename, mime_type, len(content))
    creds = credentials(settings)
    resource_type = "raw" if mime_type == "application/pdf" else "image"
    stem = re.sub(r"[^A-Za-z0-9]+", "-", filename.rsplit(".", 1)[0]).strip("-").lower()[:40] or "file"
    # Random part keeps names unguessable and unique; raw files keep their extension in the id.
    public_id = f"{stem}-{uuid.uuid4().hex[:12]}" + (".pdf" if resource_type == "raw" else "")
    params: dict[str, str | int] = {
        "folder": "/".join([ROOT_FOLDER, *(slug(p) for p in folder_path)]),
        "public_id": public_id,
        "type": DELIVERY_TYPE,
        "timestamp": int(time.time()),
    }
    if context:
        params["context"] = context
    signature = sign(params, creds.api_secret)
    async with http_client(timeout=_timeout()) as http:
        response = await http.post(
            f"{API}/{creds.cloud_name}/{resource_type}/upload",
            data={**{k: str(v) for k, v in params.items()}, "api_key": creds.api_key, "signature": signature},
            files={"file": (filename, content, mime_type)},
        )
    if response.status_code >= 300:
        message = _error(response)
        if "storage" in message.lower() and "limit" in message.lower():
            raise AppError("Cloudinary storage is full for this plan.", status_code=507, code="storage_full")
        raise UpstreamError(f"Cloudinary upload failed: {message}")
    data = response.json()
    fmt = data.get("format") or ("pdf" if resource_type == "raw" else "jpg")
    return StoredFile(
        key=f"cld:{resource_type}:{data['public_id']}:{fmt}",
        name=filename,
        mime_type=mime_type,
        size_bytes=int(data.get("bytes") or len(content)),
    )


def _error(response: httpx.Response) -> str:
    try:
        return str(response.json().get("error", {}).get("message") or response.text[:200])
    except ValueError:
        return response.text[:200]


def parse_key(key: str) -> tuple[str, str, str]:
    parts = key.split(":", 3)
    if len(parts) != 4 or parts[0] != "cld":
        raise AppError("This file was stored somewhere else and can't be shown.", status_code=404, code="not_found")
    return parts[1], parts[2], parts[3]


def download_url(settings: Settings, key: str, *, expires_in: int = 300) -> str:
    """Signed, short-lived URL for a private file (Cloudinary's private download API)."""
    creds = credentials(settings)
    resource_type, public_id, fmt = parse_key(key)
    params: dict[str, str | int] = {
        "public_id": public_id,
        "type": DELIVERY_TYPE,
        "timestamp": int(time.time()),
        "expires_at": int(time.time()) + expires_in,
    }
    if resource_type != "raw":
        params["format"] = fmt
    query = {**params, "api_key": creds.api_key, "signature": sign(params, creds.api_secret)}
    return str(httpx.URL(f"{API}/{creds.cloud_name}/{resource_type}/download", params={k: str(v) for k, v in query.items()}))


async def download_file(settings: Settings, key: str) -> bytes:
    url = download_url(settings, key)
    async with http_client(timeout=_timeout(), follow_redirects=True) as http:
        response = await http.get(url)
    if response.status_code == 404:
        raise AppError("This file is no longer in Cloudinary.", status_code=404, code="not_found")
    if response.status_code >= 300:
        raise UpstreamError(f"Could not read the file from Cloudinary: {_error(response)}")
    return response.content


async def delete_file(settings: Settings, key: str) -> None:
    """Remove a file from Cloudinary. A file that is already gone counts as deleted."""
    creds = credentials(settings)
    resource_type, public_id, _fmt = parse_key(key)
    params: dict[str, str | int] = {
        "invalidate": "true",
        "public_id": public_id,
        "timestamp": int(time.time()),
        "type": DELIVERY_TYPE,
    }
    signature = sign(params, creds.api_secret)
    async with http_client(timeout=_timeout()) as http:
        response = await http.post(
            f"{API}/{creds.cloud_name}/{resource_type}/destroy",
            data={**{k: str(v) for k, v in params.items()}, "api_key": creds.api_key, "signature": signature},
        )
    if response.status_code >= 300:
        raise UpstreamError(f"Could not delete the file from Cloudinary: {_error(response)}")
    result = (response.json() or {}).get("result")
    if result not in ("ok", "not found"):
        raise UpstreamError(f"Could not delete the file from Cloudinary: {result}")


async def storage_status(settings: Settings) -> dict:
    """Plan usage from Cloudinary's Admin API (credits, storage, bandwidth)."""
    if not settings.cloudinary_url:
        return {"configured": False}
    try:
        creds = credentials(settings)
        async with http_client(timeout=_timeout()) as http:
            response = await http.get(f"{API}/{creds.cloud_name}/usage", auth=(creds.api_key, creds.api_secret))
    except (AppError, httpx.HTTPError) as exc:
        return {"configured": True, "connected": False, "error": getattr(exc, "message", str(exc))}
    if response.status_code >= 300:
        return {"configured": True, "connected": False, "error": _error(response)}
    data = response.json()
    credits = data.get("credits") or {}
    return {
        "configured": True,
        "connected": True,
        "account": creds.cloud_name,
        "plan": data.get("plan"),
        "storage_bytes": int((data.get("storage") or {}).get("usage") or 0),
        "bandwidth_bytes": int((data.get("bandwidth") or {}).get("usage") or 0),
        "objects": int((data.get("objects") or {}).get("usage") or 0),
        "credits_used": credits.get("usage"),
        "credits_limit": credits.get("limit"),
        "credits_percent": credits.get("used_percent"),
    }
