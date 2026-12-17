"""Apply one change to many records in a single request.

Each record goes through the same database function as the single-record
endpoint (same permission checks and ledger rules), a few at a time. One
failure doesn't stop the rest; the result says which ones failed and why.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Awaitable, Callable

from app.core.exceptions import AppError

log = logging.getLogger(__name__)
CONCURRENCY = 5


async def run_each(
    rows: list[dict[str, Any]], apply: Callable[[dict[str, Any]], Awaitable[object]], *, concurrency: int = CONCURRENCY
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Run ``apply`` for every row; returns (rows done, [{id, error}])."""
    gate = asyncio.Semaphore(concurrency)
    done: list[dict[str, Any]] = []
    failed: list[dict[str, Any]] = []

    async def one(row: dict[str, Any]) -> None:
        async with gate:
            try:
                await apply(row)
                done.append(row)
            except AppError as exc:
                failed.append({"id": row["id"], "error": exc.message})
            except Exception as exc:  # noqa: BLE001 - report it, keep going with the rest
                log.warning("bulk change failed for %s: %s", row["id"], exc)
                failed.append({"id": row["id"], "error": "Could not be changed. Try again."})

    await asyncio.gather(*(one(r) for r in rows))
    # Keep the order the rows came in.
    order = {r["id"]: i for i, r in enumerate(rows)}
    done.sort(key=lambda r: order[r["id"]])
    failed.sort(key=lambda f: order[f["id"]])
    return done, failed


def missing(ids: list[str], rows: list[dict[str, Any]], label: str) -> list[dict[str, Any]]:
    found = {r["id"] for r in rows}
    return [{"id": i, "error": f"{label} not found"} for i in ids if i not in found]
