"""Google Drive storage for bills and proofs.

Uses a service account and plain HTTPS (no google-api-python-client), so it
works on Cloudflare Python Workers:
  1. sign a JWT with the service account key (RS256)
  2. exchange it for an access token
  3. multipart-upload the file into the configured folder

Share the target Drive folder with the service account's email address.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass

import httpx
import jwt

from app.core.config import Settings
from app.core.exceptions import AppError, UpstreamError

TOKEN_URL = "https://oauth2.googleapis.com/token"
UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"
SCOPE = "https://www.googleapis.com/auth/drive.file"

ALLOWED_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "application/pdf",
}

_token_cache: dict[str, tuple[float, str]] = {}


@dataclass
class DriveFile:
    id: str
    name: str
    mime_type: str
    size_bytes: int
    web_view_link: str | None
    thumbnail_link: str | None


def _service_account(settings: Settings) -> dict:
    try:
        info = json.loads(settings.google_service_account_json)
    except json.JSONDecodeError as exc:
        raise AppError("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON", status_code=500, code="not_configured") from exc
    for key in ("client_email", "private_key"):
        if key not in info:
            raise AppError(f"Service account JSON is missing {key}", status_code=500, code="not_configured")
    return info


async def _access_token(settings: Settings, http: httpx.AsyncClient) -> str:
    info = _service_account(settings)
    cached = _token_cache.get(info["client_email"])
    if cached and cached[0] > time.time() + 60:
        return cached[1]
    now = int(time.time())
    assertion = jwt.encode(
        {"iss": info["client_email"], "scope": SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 3600},
        info["private_key"],
        algorithm="RS256",
    )
    response = await http.post(
        TOKEN_URL,
        data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion},
    )
    if response.status_code != 200:
        raise UpstreamError(f"Google auth failed: {response.text[:200]}")
    payload = response.json()
    _token_cache[info["client_email"]] = (time.time() + int(payload.get("expires_in", 3600)), payload["access_token"])
    return payload["access_token"]


def validate_upload(settings: Settings, filename: str, mime_type: str, size: int) -> None:
    if not settings.drive_enabled:
        raise AppError("File uploads are not configured on the server.", status_code=503, code="not_configured")
    if mime_type not in ALLOWED_MIME_TYPES:
        raise AppError("Only JPG, PNG, WEBP, HEIC images or PDF files are allowed.", status_code=415, code="unsupported_type")
    if size <= 0:
        raise AppError("The file is empty.")
    if size > settings.max_upload_bytes:
        raise AppError(f"File is too large (max {settings.max_upload_bytes // (1024 * 1024)} MB).", status_code=413, code="too_large")
    if not filename or len(filename) > 200:
        raise AppError("Invalid file name.")


async def upload_file(settings: Settings, filename: str, mime_type: str, content: bytes, *, description: str = "") -> DriveFile:
    validate_upload(settings, filename, mime_type, len(content))
    boundary = f"vf-{uuid.uuid4().hex}"
    metadata = {"name": filename, "parents": [settings.google_drive_folder_id], "description": description}
    body = (
        f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{json.dumps(metadata)}\r\n"
        f"--{boundary}\r\nContent-Type: {mime_type}\r\n\r\n"
    ).encode() + content + f"\r\n--{boundary}--".encode()

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as http:
        token = await _access_token(settings, http)
        response = await http.post(
            UPLOAD_URL,
            params={"uploadType": "multipart", "fields": "id,name,mimeType,size,webViewLink,thumbnailLink", "supportsAllDrives": "true"},
            headers={"Authorization": f"Bearer {token}", "Content-Type": f"multipart/related; boundary={boundary}"},
            content=body,
        )
    if response.status_code >= 300:
        raise UpstreamError(f"Google Drive upload failed: {response.text[:200]}")
    data = response.json()
    return DriveFile(
        id=data["id"],
        name=data.get("name", filename),
        mime_type=data.get("mimeType", mime_type),
        size_bytes=int(data.get("size") or len(content)),
        web_view_link=data.get("webViewLink"),
        thumbnail_link=data.get("thumbnailLink"),
    )
