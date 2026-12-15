"""Money helpers. All amounts are integer paise; rupees exist only at the edges."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

MAX_PAISE = 100_000_000_000  # ₹100 crore: sanity cap, mirrors the DB check constraint


def rupees_to_paise(value: str | int | float | Decimal) -> int:
    """Convert a rupee amount to paise without float rounding errors."""
    try:
        amount = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid amount: {value!r}") from exc
    return int(amount * 100)


def paise_to_rupees(paise: int) -> Decimal:
    return (Decimal(paise) / 100).quantize(Decimal("0.01"))


def format_inr(paise: int) -> str:
    """Format paise with Indian digit grouping, e.g. 12345678 -> '₹1,23,456.78'."""
    negative = paise < 0
    rupees, fraction = divmod(abs(paise), 100)
    digits = str(rupees)
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups + [tail])
    text = f"₹{digits}.{fraction:02d}"
    return f"-{text}" if negative else text


def validate_paise(value: int) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError("Amount must be an integer number of paise")
    if value <= 0:
        raise ValueError("Amount must be greater than zero")
    if value > MAX_PAISE:
        raise ValueError("Amount is too large")
    return value
