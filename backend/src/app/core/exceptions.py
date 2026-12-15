"""Application errors and their HTTP mapping."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, *, status_code: int | None = None, code: str | None = None):
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if code is not None:
            self.code = code


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class PermissionDeniedError(AppError):
    status_code = 403
    code = "permission_denied"


class AuthenticationError(AppError):
    status_code = 401
    code = "unauthenticated"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class UpstreamError(AppError):
    status_code = 502
    code = "upstream_error"


# PostgreSQL / PostgREST error code -> our error class
_PG_CODE_MAP: dict[str, type[AppError]] = {
    "42501": PermissionDeniedError,  # insufficient_privilege / RLS / require_permission
    "28000": AuthenticationError,
    "23505": ConflictError,  # unique_violation (duplicate reference)
    "P0002": NotFoundError,  # no_data_found (raised by our RPCs)
    "PGRST116": NotFoundError,  # .single() returned 0 rows
    "PGRST301": AuthenticationError,  # JWT expired / invalid
    "PGRST303": AuthenticationError,
}


def error_from_postgrest(status: int, payload: dict | None) -> AppError:
    payload = payload or {}
    pg_code = str(payload.get("code") or "")
    message = payload.get("message") or payload.get("msg") or "Database request failed"
    if pg_code == "23505" and "duplicate key" in message:
        message = "This record already exists (duplicate reference)."
    if pg_code == "23503":
        message = "Referenced record does not exist."
    if pg_code == "23514":
        message = "A value failed validation: " + (payload.get("details") or message)
    cls = _PG_CODE_MAP.get(pg_code)
    if cls is None:
        if status in (401,):
            cls = AuthenticationError
        elif status == 403:
            cls = PermissionDeniedError
        elif status == 404:
            cls = NotFoundError
        elif status >= 500:
            cls = UpstreamError
        else:
            cls = AppError
    return cls(message)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"error": {"code": exc.code, "message": exc.message}})

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = [
            {"field": ".".join(str(p) for p in err["loc"][1:]), "message": err["msg"]} for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={"error": {"code": "validation_error", "message": "Please check the highlighted fields.", "details": details}},
        )

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:  # pragma: no cover - safety net
        logger.exception("Unhandled error: %s", exc)
        return JSONResponse(status_code=500, content={"error": {"code": "internal_error", "message": "Something went wrong."}})
