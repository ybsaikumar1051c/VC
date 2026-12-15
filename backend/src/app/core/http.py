"""httpx client factory that also works on Cloudflare Python Workers.

On Workers (Pyodide) raw sockets/SSL are unavailable, so requests are sent
through the runtime's ``fetch`` via a tiny httpx transport. Everywhere else
the normal httpx transport is used.
"""

from __future__ import annotations

import sys
from typing import Any

import httpx

IS_WORKERS = sys.platform == "emscripten"

# Hop-by-hop / runtime-managed headers that fetch sets itself.
_SKIP_REQUEST = {"host", "content-length", "connection", "accept-encoding", "transfer-encoding"}
# fetch already decodes the body, so these would make httpx decode twice.
_SKIP_RESPONSE = {"content-encoding", "content-length", "transfer-encoding"}


class FetchTransport(httpx.AsyncBaseTransport):
    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        from pyodide.ffi import to_js  # noqa: PLC0415
        from pyodide.http import pyfetch  # noqa: PLC0415

        body = await request.aread()
        headers = {k: v for k, v in request.headers.items() if k.lower() not in _SKIP_REQUEST}
        options: dict[str, Any] = {"method": request.method, "headers": headers}
        if body:
            options["body"] = to_js(body)
        try:
            resp = await pyfetch(str(request.url), **options)
        except OSError as exc:  # network failure surfaced by pyfetch
            raise httpx.ConnectError(str(exc), request=request) from exc
        content = await resp.bytes()
        out_headers = [(k, v) for k, v in resp.headers.items() if k.lower() not in _SKIP_RESPONSE]
        return httpx.Response(resp.status, headers=out_headers, content=content, request=request)


def http_client(**kwargs: Any) -> httpx.AsyncClient:
    """Return an ``httpx.AsyncClient`` suited to the current runtime."""
    if IS_WORKERS:
        kwargs.setdefault("transport", FetchTransport())
    return httpx.AsyncClient(**kwargs)
