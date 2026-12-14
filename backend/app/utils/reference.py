"""Human-readable, idempotent record references.

The frontend sends an ``Idempotency-Key`` (a UUID generated when a form is
opened). The same key always yields the same reference, and references are
UNIQUE in the database, so a double click or a network retry can never create
two collections, bids or expenses.
"""

from __future__ import annotations

import hashlib
import secrets

# Crockford-style alphabet: no I, L, O, U to avoid misreading on receipts
_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

PREFIXES = {
    "collection": "CH",
    "auction": "AU",
    "bid": "BID",
    "expense": "EX",
}


def _encode(data: bytes, length: int) -> str:
    number = int.from_bytes(data, "big")
    chars = []
    for _ in range(length):
        number, rem = divmod(number, len(_ALPHABET))
        chars.append(_ALPHABET[rem])
    return "".join(chars)


def make_reference(kind: str, idempotency_key: str | None = None, length: int = 10) -> str:
    prefix = PREFIXES.get(kind)
    if prefix is None:
        raise ValueError(f"Unknown reference kind: {kind}")
    if idempotency_key:
        digest = hashlib.sha256(f"{kind}:{idempotency_key.strip()}".encode()).digest()
    else:
        digest = secrets.token_bytes(16)
    return f"{prefix}-{_encode(digest, length)}"
