"""Small helpers for building PostgREST query parameters safely, and search."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Any

from app.schemas.common import Page

_UNSAFE = re.compile(r"[,()*:\\\"'%]")
_AMOUNT = re.compile(r"^(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?\s*(?:/-)?$", re.IGNORECASE)
_PHONE_CHARS = re.compile(r"^[\d\s+()-]+$")
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)
MAX_WORDS = 5
log = logging.getLogger(__name__)


def safe_search(term: str | None) -> str | None:
    """Strip characters that have meaning in PostgREST filter syntax."""
    if not term:
        return None
    cleaned = " ".join(_UNSAFE.sub(" ", term).split())
    return cleaned[:80] or None


@dataclass
class Search:
    """What someone typed in a search box, understood a little.

    * words: every word must match (in any of the searched fields), so
      "ramesh reddy" finds "Reddy Ramesh" and "Ramesh K. Reddy";
    * phone: digits of a phone number typed with spaces, +91 or a leading 0;
    * amount_paise: "500", "₹5,000" or "1,00,000" also finds that amount.
    """

    text: str
    words: list[str] = field(default_factory=list)
    phone: str | None = None
    amount_paise: int | None = None


def parse_search(term: str | None) -> Search | None:
    raw = (term or "").strip()[:80]
    text = safe_search(raw)
    if not text:
        return None
    words = list(dict.fromkeys(w for w in text.split(" ") if w))[:MAX_WORDS]
    s = Search(text=text, words=words)

    if _PHONE_CHARS.match(raw):
        digits = re.sub(r"\D", "", raw)
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if len(digits) >= 4:
            s.phone = digits

    m = _AMOUNT.match(raw)
    if m:
        rupees = int(m.group(1).replace(",", ""))
        paise = int((m.group(2) or "0").ljust(2, "0"))
        if 0 < rupees <= 100_000_000:  # up to ₹10 crore; longer numbers are phone numbers, not amounts
            s.amount_paise = rupees * 100 + paise
    return s


def _like(column: str, value: str) -> str:
    return f"{column}.ilike.*{value}*"


def word_groups(s: Search, columns: list[str], *, phone_column: str | None = None, amount_column: str | None = None,
                extra: list[str] | None = None) -> list[str]:
    """PostgREST conditions (to AND together): one or(...) per word.

    A phone number or an amount is one condition instead of words. ``extra``
    conditions (e.g. a donor id list) are alternatives for the whole term.
    """
    alternatives = list(extra or [])
    if s.amount_paise is not None and amount_column:
        alternatives.append(f"{amount_column}.eq.{s.amount_paise}")
    if s.phone and phone_column:
        alternatives.append(_like(phone_column, s.phone))
    if alternatives and (s.phone or s.amount_paise is not None):
        # A number: match it as a phone/amount, or as text in one go ("2026", "CH-0012").
        alternatives += [_like(c, s.text) for c in columns]
        return [f"or({','.join(alternatives)})"]
    if len(s.words) == 1 or not s.words:
        return [f"or({','.join(alternatives + [_like(c, s.text) for c in columns])})"]
    groups = [f"or({','.join(_like(c, w) for c in columns)})" for w in s.words]
    if alternatives:
        # Whole-term alternatives (like a reference) OR every word matching.
        return [f"or({','.join(alternatives)},and({','.join(groups)}))"]
    return groups


def add_conditions(params: dict[str, str], conditions: list[str]) -> None:
    """AND ``conditions`` into ``params`` (keeping an existing ``and=(...)``)."""
    if not conditions:
        return
    existing = params.get("and")
    parts = [existing[1:-1]] if existing else []
    params["and"] = f"({','.join(parts + conditions)})"


FUZZY_LIMIT = 150  # ids per search: keeps the request URL short


async def fuzzy_ids(db: Any, token: str, festival_id: str, kind: str, s: Search) -> list[str]:
    """Ids of rows that match with spelling differences (migration 030), or [] if unavailable.

    Not used for numbers (phones, amounts, references): those must match exactly.
    """
    if s.phone or s.amount_paise is not None or not any(len(w) >= 3 for w in s.words):
        return []
    try:
        rows = await db.rpc("fuzzy_search_ids", token, {"p_festival": festival_id, "p_kind": kind, "p_term": s.text})
    except Exception as exc:  # noqa: BLE001 - normal search still works without it
        log.info("fuzzy search unavailable: %s", exc)
        return []
    if not isinstance(rows, list):
        return []
    ids = [r if isinstance(r, str) else (r.get("fuzzy_search_ids") or r.get("id")) if isinstance(r, dict) else None for r in rows]
    return [i for i in ids if isinstance(i, str) and _UUID.match(i)][:FUZZY_LIMIT]


def ids_in(column: str, ids: list[str]) -> list[str]:
    return [f"{column}.in.({','.join(ids)})"] if ids else []


def page_of(items: list[Any], total: int | None, page: int, page_size: int) -> Page[Any]:
    return Page[Any](items=items, total=total if total is not None else len(items), page=page, page_size=page_size)
