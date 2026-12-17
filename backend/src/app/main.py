"""Chanda Book API — FastAPI application."""

from __future__ import annotations

from urllib.parse import parse_qsl, urlencode

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import auctions, auth, collections, dashboard, donors, events, expenses, imports, members, push, reports, settings, transactions, uploads
from app.core.background import RunDeferred
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.http import IS_WORKERS


class DropEmptyQueryParams:
    """Treat ``?status=&payment_mode=`` like an absent filter instead of a validation error."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("query_string"):
            pairs = parse_qsl(scope["query_string"].decode("latin-1"), keep_blank_values=True)
            kept = [(k, v) for k, v in pairs if v != ""]
            if len(kept) != len(pairs):
                scope = dict(scope, query_string=urlencode(kept).encode("latin-1"))
        await self.app(scope, receive, send)


def create_app() -> FastAPI:
    config = get_settings()
    app = FastAPI(
        title=config.app_name,
        version="1.0.0",
        description="Festival finance management: Chandha, laddu auctions, expenses and a shared ledger.",
        docs_url=None if config.is_production or IS_WORKERS else "/docs",
        openapi_url=None if config.is_production or IS_WORKERS else "/openapi.json",
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Festival-Id", "Idempotency-Key"],
    )
    app.add_middleware(DropEmptyQueryParams)
    # Outermost: push notifications and other deferred work run after the response is sent.
    app.add_middleware(RunDeferred)
    register_exception_handlers(app)

    api = APIRouter(prefix="/api/v1")
    for module in (auth, dashboard, collections, donors, auctions, expenses, transactions, reports, members, uploads, settings, events, imports, push):
        api.include_router(module.router)
    app.include_router(api)

    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
