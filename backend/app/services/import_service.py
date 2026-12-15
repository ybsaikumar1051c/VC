"""Import Chandha (donors) and bills from an Excel / CSV sheet.

The frontend reads the file and maps its columns; this module reads the
cells (amounts like "Rs 1,00,000/-", dates like 14-09-2025, "PhonePe" as
UPI), then hands the clean rows to the database function import_records,
which matches or creates donors and years and saves everything in one
transaction. A preview runs the same function and rolls it back.
"""

from __future__ import annotations

import re
from collections import Counter
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from app.core.dependencies import FestivalContext
from app.database.supabase_client import SupabaseClient
from app.schemas.imports import ImportRequest, ImportRow
from app.utils.dates import today_ist

MAX_PAISE = 100_000_000_000

_MODES = {
    "cash": "cash",
    "hand": "cash",
    "upi": "upi",
    "phonepe": "upi",
    "phone pe": "upi",
    "gpay": "upi",
    "g pay": "upi",
    "google pay": "upi",
    "googlepay": "upi",
    "paytm": "upi",
    "bhim": "upi",
    "online": "upi",
    "qr": "upi",
    "bank": "bank_transfer",
    "bank transfer": "bank_transfer",
    "bank_transfer": "bank_transfer",
    "transfer": "bank_transfer",
    "neft": "bank_transfer",
    "imps": "bank_transfer",
    "rtgs": "bank_transfer",
    "account": "bank_transfer",
    "cheque": "cheque",
    "check": "cheque",
    "chq": "cheque",
    "dd": "cheque",
}

_MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


class CellError(ValueError):
    pass


def _text(value: Any) -> str | None:
    if value is None:
        return None
    value = re.sub(r"\s+", " ", str(value)).strip()
    return value or None


def parse_amount(value: Any) -> int:
    """'₹1,00,000/-', 'Rs. 500', '1500.50', 2500 -> paise."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        number = Decimal(str(value))
    else:
        text = _text(value)
        if not text:
            raise CellError("Amount is missing")
        cleaned = re.sub(r"(?i)(₹|rs\.?|inr|/-|rupees?)", "", text).replace(",", "").replace(" ", "")
        if cleaned.endswith("."):
            cleaned = cleaned[:-1]
        try:
            number = Decimal(cleaned)
        except InvalidOperation:
            raise CellError(f"Amount '{text}' is not a number") from None
    paise = int((number * 100).quantize(Decimal("1")))
    if paise <= 0:
        raise CellError("Amount must be more than zero")
    if paise > MAX_PAISE:
        raise CellError("Amount is too large")
    return paise


def parse_year(value: Any) -> int | None:
    """2025, '2025', 2025.0, '2025-26' -> 2025."""
    if value is None or value == "":
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    match = re.search(r"(19|20)\d{2}", str(value))
    if not match:
        raise CellError(f"Year '{value}' is not a year")
    return int(match.group(0))


def parse_date(value: Any) -> date | None:
    """ISO (from Excel cells), DD-MM-YYYY, DD/MM/YY, DD.MM.YYYY, 14 Sep 2025."""
    text = _text(value)
    if not text:
        return None
    text = text.split("T")[0]
    try:
        m = re.fullmatch(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", text)
        if m:
            return date(int(m[1]), int(m[2]), int(m[3]))
        m = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})", text)
        if m:
            year = int(m[3])
            if year < 100:
                year += 2000
            return date(year, int(m[2]), int(m[1]))  # Indian order: day first
        m = re.fullmatch(r"(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[,]?[- ](\d{4})", text)
        if m and m[2].lower() in _MONTHS:
            return date(int(m[3]), _MONTHS[m[2].lower()], int(m[1]))
    except ValueError:
        raise CellError(f"Date '{text}' is not a real date") from None
    for fmt in ("%B %d, %Y", "%b %d, %Y", "%d %B %Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise CellError(f"Date '{text}' is not understood: use DD-MM-YYYY")


def parse_mode(value: Any) -> str | None:
    text = _text(value)
    if not text:
        return None
    key = text.lower().replace("-", " ").strip(". ")
    if key in _MODES:
        return _MODES[key]
    for word, mode in _MODES.items():
        if len(word) > 2 and word in key:
            return mode
    raise CellError(f"Payment mode '{text}' is not understood: use Cash, UPI, Bank transfer or Cheque")


def clean_phone(value: Any) -> tuple[str | None, str | None]:
    """Digits only (India: last 10). Returns (phone, warning)."""
    text = _text(value)
    if not text:
        return None, None
    if isinstance(value, float) and value.is_integer():
        text = str(int(value))
    digits = re.sub(r"\D", "", text)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if 6 <= len(digits) <= 15:
        return digits, None
    return None, f"Phone '{text}' ignored: not a valid number"


def clean_row(kind: str, row: ImportRow) -> tuple[dict[str, Any], str | None]:
    """The row as import_records expects it, plus a warning. Raises CellError."""
    amount_paise = parse_amount(row.amount)
    when = parse_date(row.date)
    year = parse_year(row.year)
    if when and when > today_ist():
        raise CellError(f"Date {when:%d-%m-%Y} is in the future")
    out: dict[str, Any] = {
        "amount_paise": amount_paise,
        "year": year or (when.year if when else None),
        "date": when.isoformat() if when else None,
        "payment_mode": parse_mode(row.payment_mode),
        "notes": _text(row.notes),
    }
    warning = None
    if kind == "chandha":
        name = _text(row.name)
        if not name:
            raise CellError("Donor name is missing")
        phone, warning = clean_phone(row.phone)
        out.update(name=name[:120], phone=phone, area=_text(row.area))
    else:
        title = _text(row.title) or _text(row.name)
        if not title or len(title) < 2:
            raise CellError("Bill title is missing")
        out.update(title=title[:160], category=_text(row.category), vendor=_text(row.vendor))
    return out, warning


def _summary(rows: list[dict[str, Any]], kind: str) -> dict[str, Any]:
    ok = [r for r in rows if r["status"] == "ok"]
    counts = Counter(r["status"] for r in rows)
    years: dict[str, dict[str, int]] = {}
    for r in ok:
        y = years.setdefault(str(r.get("year")), {"count": 0, "amount_paise": 0})
        y["count"] += 1
        y["amount_paise"] += int(r.get("amount_paise") or 0)
    summary: dict[str, Any] = {
        "total": len(rows),
        "ok": counts["ok"],
        "duplicate": counts["duplicate"],
        "error": counts["error"],
        "amount_paise": sum(int(r.get("amount_paise") or 0) for r in ok),
        "years": dict(sorted(years.items())),
    }
    if kind == "chandha":
        summary["donors_new"] = len({(r.get("year"), r.get("phone") or (r.get("name") or "").lower()) for r in ok if r.get("donor") == "new"})
        summary["donors_existing"] = sum(1 for r in ok if r.get("donor") == "existing")
    else:
        summary["categories_new"] = sorted({r["category"] for r in ok if r.get("category_new")})
    return summary


async def run_import(db: SupabaseClient, ctx: FestivalContext, payload: ImportRequest, *, dry_run: bool) -> dict[str, Any]:
    clean: list[dict[str, Any]] = []
    lines: list[int] = []
    warnings: dict[int, str] = {}
    results: list[dict[str, Any]] = []
    for row in payload.rows:
        try:
            data, warning = clean_row(payload.kind, row)
        except CellError as exc:
            results.append({"line": row.line, "status": "error", "message": str(exc), "name": _text(row.name) or _text(row.title)})
            continue
        clean.append(data)
        lines.append(row.line)
        if warning:
            warnings[row.line] = warning

    created: list[dict[str, Any]] = []
    if clean:
        response = await db.rpc(
            "import_records",
            ctx.token,
            {"p_festival": ctx.festival_id, "p_kind": payload.kind, "p_rows": clean, "p_dry_run": dry_run},
        )
        created = response.get("festivals_created") or []
        for item in response.get("rows") or []:
            index = int(item.pop("row")) - 1
            line = lines[index]
            item["line"] = line
            if dry_run:
                item.pop("id", None)  # rolled back: the id does not exist
            if line in warnings:
                item["message"] = "; ".join(m for m in (item.get("message"), warnings[line]) if m)
            if item["status"] == "error" and not item.get("name"):
                item["name"] = clean[index].get("name") or clean[index].get("title")
            results.append(item)

    results.sort(key=lambda r: r["line"])
    return {
        "kind": payload.kind,
        "dry_run": dry_run,
        "rows": results,
        "festivals_created": [{"year": f.get("year"), "name": f.get("name")} for f in created],
        "summary": _summary(results, payload.kind),
    }
