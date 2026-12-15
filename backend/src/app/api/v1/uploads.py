import logging
import re
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from fastapi.responses import Response

from app.core.config import get_settings
from app.core.dependencies import FestivalContext, get_festival_context, require, validate_uuid
from app.core.exceptions import AppError
from app.core.permissions import Permission
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.services import storage_service
from app.utils.dates import today_ist

router = APIRouter(prefix="/uploads", tags=["uploads"])
log = logging.getLogger(__name__)

TABLES = {"expense": "expenses", "collection": "collections", "auction": "auctions", "festival": "festivals"}


def _safe_name(name: str) -> str:
    name = re.sub(r"[\\/:*?\"<>|\r\n]+", " ", name).strip()
    return name[-120:] or "file"


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload(
    file: UploadFile = File(...),
    entity_type: Literal["expense", "collection", "auction", "festival"] = Form(...),
    entity_id: str = Form(...),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    """Upload a bill / proof image to Cloudinary (private) and link it to a record.

    Stored under vinayaka-finance/<festival>/<expenses|chandha|auction|festival>/.
    """
    settings = get_settings()
    validate_uuid(entity_id, "entity id")

    # The record must exist in this festival (RLS hides other festivals' rows).
    table = TABLES[entity_type]
    match = {"id": f"eq.{entity_id}", "select": "id" if entity_type == "festival" else "id,reference"}
    if entity_type != "festival":
        match["festival_id"] = f"eq.{ctx.festival_id}"
    elif entity_id != ctx.festival_id:
        raise AppError("Files can only be attached to the current festival.", status_code=403, code="permission_denied")
    record = await db.select_one(table, ctx.token, match)
    if not record:
        raise AppError(f"{entity_type.title()} not found", status_code=404, code="not_found")
    festival = await db.select_one("festivals", ctx.token, {"id": f"eq.{ctx.festival_id}", "select": "name,year"})
    festival_folder = (festival or {}).get("name") or "Festival"
    if festival and str(festival.get("year")) not in festival_folder:
        festival_folder = f"{festival_folder} {festival['year']}"

    content = await file.read(settings.max_upload_bytes + 1)
    original = _safe_name(file.filename or "upload")
    stored_name = " ".join(p for p in (today_ist().isoformat(), record.get("reference"), original) if p)
    stored = await storage_service.upload_file(
        settings,
        stored_name,
        file.content_type or "application/octet-stream",
        content,
        folder_path=[festival_folder, storage_service.ENTITY_FOLDER[entity_type]],
        context=f"reference={record.get('reference') or entity_id}|entity={entity_type}",
    )
    rows = await db.insert(
        "file_attachments",
        ctx.token,
        {
            "festival_id": ctx.festival_id,
            "entity_type": entity_type,
            "entity_id": entity_id,
            # column name predates Cloudinary: holds the storage key (see storage_service)
            "drive_file_id": stored.key,
            "file_name": original,
            "mime_type": stored.mime_type,
            "size_bytes": stored.size_bytes,
            "web_view_link": None,
            "thumbnail_link": None,
            "uploaded_by": ctx.user.id,
        },
    )
    return rows[0]


@router.get("/storage")
async def storage(ctx: FestivalContext = Depends(require(Permission.SETTINGS_MANAGE))):
    """Whether Cloudinary is connected and how much of the plan is used (admins)."""
    return await storage_service.storage_status(get_settings())


@router.get("/{attachment_id}/file")
async def attachment_file(
    attachment_id: str,
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    """The file itself, for any member of the festival. Files have no public link."""
    validate_uuid(attachment_id, "file id")
    row = await db.select_one(
        "file_attachments",
        ctx.token,
        {"id": f"eq.{attachment_id}", "festival_id": f"eq.{ctx.festival_id}", "select": "drive_file_id,file_name,mime_type"},
    )
    if not row:
        raise AppError("File not found", status_code=404, code="not_found")
    content = await storage_service.download_file(get_settings(), row["drive_file_id"])
    ascii_name = row["file_name"].encode("ascii", "ignore").decode() or "file"
    return Response(
        content=content,
        media_type=row["mime_type"],
        headers={
            "Cache-Control": "private, max-age=86400",
            "Content-Disposition": f'inline; filename="{ascii_name.replace(chr(34), "")}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_attachment(
    attachment_id: str,
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    """Delete an attached bill/photo: the person who uploaded it, or an admin."""
    validate_uuid(attachment_id, "file id")
    match = {"id": f"eq.{attachment_id}", "festival_id": f"eq.{ctx.festival_id}"}
    row = await db.select_one("file_attachments", ctx.token, {**match, "select": "id,drive_file_id,uploaded_by"})
    if not row:
        raise AppError("File not found", status_code=404, code="not_found")
    if row.get("uploaded_by") != ctx.user.id and not ctx.can(Permission.SETTINGS_MANAGE):
        raise AppError("Only the person who uploaded this file, or an admin, can delete it.", status_code=403, code="permission_denied")
    deleted = await db.delete("file_attachments", ctx.token, match)
    if not deleted:
        raise AppError("Only the person who uploaded this file, or an admin, can delete it.", status_code=403, code="permission_denied")
    key = row.get("drive_file_id") or ""
    if key.startswith("cld:"):
        try:
            await storage_service.delete_file(get_settings(), key)
        except Exception:  # the record is gone; a leftover file only costs storage
            log.warning("Cloudinary delete failed for attachment %s", attachment_id, exc_info=True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
