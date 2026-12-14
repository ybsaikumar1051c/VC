"""Vinayaka Finance API — FastAPI application."""

from __future__ import annotations

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import auctions, auth, collections, dashboard, donors, expenses, members, reports, settings, transactions, uploads
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers


def create_app() -> FastAPI:
    config = get_settings()
    app = FastAPI(
        title=config.app_name,
        version="1.0.0",
        description="Festival finance management: Chandha, laddu auctions, expenses and a shared ledger.",
        docs_url=None if config.is_production else "/docs",
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Festival-Id", "Idempotency-Key"],
    )
    register_exception_handlers(app)

    api = APIRouter(prefix="/api/v1")
    for module in (auth, dashboard, collections, donors, auctions, expenses, transactions, reports, members, uploads, settings):
        api.include_router(module.router)
    app.include_router(api)

    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
