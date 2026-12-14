"""Small helpers for building PostgREST query parameters safely."""

from __future__ import annotations

import re
from typing import Any

from app.schemas.common import Page

_UNSAFE = re.compile(r"[,()*:\\\"']")


def safe_search(term: str | None) -> str | None:
    """Strip characters that have meaning in PostgREST filter syntax."""
    if not term:
        return None
    cleaned = _UNSAFE.sub(" ", term).strip()
    return cleaned[:80] or None


def page_of(items: list[Any], total: int | None, page: int, page_size: int) -> Page[Any]:
    return Page[Any](items=items, total=total if total is not None else len(items), page=page, page_size=page_size)
