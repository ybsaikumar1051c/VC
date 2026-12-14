from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

Direction = Literal["credit", "debit"]
SourceType = Literal["collection", "auction", "expense", "reversal", "opening"]


class Transaction(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    direction: Direction
    amount_paise: int
    source_type: SourceType
    source_id: str | None = None
    reference: str
    description: str
    payment_mode: str | None = None
    reversal_of: str | None = None
    transaction_date: date
    created_by: str | None = None
    created_at: datetime | None = None


class Receipt(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    receipt_no: str
    source_type: Literal["collection", "auction"]
    source_id: str
    donor_name: str
    amount_paise: int
    payment_mode: str | None = None
    issued_at: datetime | None = None
    cancelled_at: datetime | None = None
    cancel_reason: str | None = None


class FileAttachment(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    festival_id: str
    entity_type: str
    entity_id: str
    drive_file_id: str
    file_name: str
    mime_type: str | None = None
    size_bytes: int | None = None
    web_view_link: str | None = None
    thumbnail_link: str | None = None
    created_at: datetime | None = None


class AuditLog(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: int
    festival_id: str | None = None
    table_name: str
    record_id: str | None = None
    action: Literal["INSERT", "UPDATE", "DELETE"]
    old_data: dict[str, Any] | None = None
    new_data: dict[str, Any] | None = None
    changed_fields: list[str] | None = None
    actor_id: str | None = None
    created_at: datetime | None = None
