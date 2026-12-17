"""Work that runs after the response has been sent (push notifications).

``defer(job)`` queues a coroutine function for the current request; the
``RunDeferred`` middleware runs the queue once the response is out, so the
person who tapped the button never waits for it. On Cloudflare Workers the
ASGI adapter keeps the request alive (``waitUntil``) until the app returns,
so the queued work still finishes. A failing job is logged and ignored.
"""

from __future__ import annotations

import asyncio
import logging
from contextvars import ContextVar
from typing import Awaitable, Callable

log = logging.getLogger(__name__)
JOB_TIMEOUT = 10.0

Job = Callable[[], Awaitable[object]]
_queue: ContextVar[list[Job] | None] = ContextVar("deferred_jobs", default=None)


def defer(job: Job) -> bool:
    """Queue ``job`` for after the response. False when there is no request to attach it to."""
    queue = _queue.get()
    if queue is None:
        return False
    queue.append(job)
    return True


class RunDeferred:
    """ASGI middleware: run the request's deferred jobs after its response is sent."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        jobs: list[Job] = []
        token = _queue.set(jobs)
        try:
            await self.app(scope, receive, send)
        finally:
            _queue.reset(token)
            for job in jobs:
                try:
                    await asyncio.wait_for(job(), timeout=JOB_TIMEOUT)
                except Exception as exc:  # noqa: BLE001 - never affects the response already sent
                    log.warning("deferred job failed: %s", exc)
