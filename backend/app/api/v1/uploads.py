from typing import Literal

from fastapi import APIRouter, Depends, File, Form, UploadFile, status

from app.core.config import get_settings
from app.core.dependencies import FestivalContext, get_festival_context, validate_uuid
from app.core.exceptions import AppError
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.services import drive_service

router = APIRouter(prefix="/uploads", tags=["uploads"])


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload(
    file: UploadFile = File(...),
    entity_type: Literal["expense", "collection", "auction", "festival"] = Form(...),
    entity_id: str = Form(...),
    ctx: FestivalContext = Depends(get_festival_context),
    db: SupabaseClient = Depends(get_db),
):
    """Upload a bill / proof image to Google Drive and link it to a record."""
    settings = get_settings()
    validate_uuid(entity_id, "entity id")

    # The record must exist in this festival (RLS hides other festivals' rows).
    table = {"expense": "expenses", "collection": "collections", "auction": "auctions", "festival": "festivals"}[entity_type]
    match = {"id": f"eq.{entity_id}", "select": "id"}
    if entity_type != "festival":
        match["festival_id"] = f"eq.{ctx.festival_id}"
    elif entity_id != ctx.festival_id:
        raise AppError("Files can only be attached to the current festival.", status_code=403, code="permission_denied")
    if not await db.select_one(table, ctx.token, match):
        raise AppError(f"{entity_type.title()} not found", status_code=404, code="not_found")

    content = await file.read(settings.max_upload_bytes + 1)
    drive_file = await drive_service.upload_file(
        settings,
        file.filename or "upload",
        file.content_type or "application/octet-stream",
        content,
        description=f"Vinayaka Finance {entity_type} {entity_id}",
    )
    rows = await db.insert(
        "file_attachments",
        ctx.token,
        {
            "festival_id": ctx.festival_id,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "drive_file_id": drive_file.id,
            "file_name": drive_file.name,
            "mime_type": drive_file.mime_type,
            "size_bytes": drive_file.size_bytes,
            "web_view_link": drive_file.web_view_link,
            "thumbnail_link": drive_file.thumbnail_link,
            "uploaded_by": ctx.user.id,
        },
    )
    return rows[0]
