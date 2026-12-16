"""Test fixtures: an in-memory stand-in for Supabase.

The real business rules (ledger posting, status transitions) live in SQL and
are covered by the migrations' constraints. These tests cover the API layer:
auth, permissions, validation, idempotency and correct RPC calls.
"""

from __future__ import annotations

import copy
import os
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("SUPABASE_URL", "https://test.supabase.co")
os.environ.setdefault("SUPABASE_ANON_KEY", "anon")
# A placeholder secret key so invite/email routes run (calls go to the fake client, never Supabase).
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "service")
# Tests never use real storage keys from backend/.env (loaded with setdefault, so this wins).
os.environ["CLOUDINARY_URL"] = ""

from app.core import security  # noqa: E402
from app.core.exceptions import AuthenticationError, ConflictError  # noqa: E402
from app.database.connection import get_db  # noqa: E402
from app.main import app  # noqa: E402

FESTIVAL_ID = "11111111-1111-1111-1111-111111111111"
OTHER_FESTIVAL_ID = "22222222-2222-2222-2222-222222222222"

USERS = {
    "admin-token": {"id": "aaaaaaaa-0000-0000-0000-000000000001", "email": "admin@example.com", "role": "admin", "permissions": ["*"]},
    "treasurer-token": {
        "id": "aaaaaaaa-0000-0000-0000-000000000002",
        "email": "treasurer@example.com",
        "role": "treasurer",
        "permissions": ["collections.create", "collections.verify", "donors.manage", "auctions.manage", "auctions.bid",
                        "expenses.create", "expenses.approve", "expenses.pay", "transactions.reverse", "reports.export", "audit.view"],
    },
    "member-token": {
        "id": "aaaaaaaa-0000-0000-0000-000000000003",
        "email": "member@example.com",
        "role": "member",
        "permissions": ["collections.create", "donors.manage", "auctions.bid", "expenses.create"],
    },
}

UNIQUE_COLUMNS = {"reference"}


class FakeSupabase:
    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = {}
        self.rpc_calls: list[tuple[str, dict[str, Any]]] = []
        self.rpc_results: dict[str, Any] = {}
        festival = {"id": FESTIVAL_ID, "name": "Test Festival", "year": 2026, "start_date": "2026-08-01",
                    "end_date": "2026-09-30", "is_active": True, "currency": "INR"}
        self.tables["festivals"] = [festival]
        self.tables["festival_members"] = [
            {
                "id": str(uuid.uuid4()),
                "festival_id": FESTIVAL_ID,
                "user_id": u["id"],
                "role_code": u["role"],
                "is_active": "true",
                "roles": {"permissions": u["permissions"]},
                "role": {"name": u["role"].title(), "permissions": u["permissions"]},
                "festival": festival,
            }
            for u in USERS.values()
        ]
        self.tables["users"] = [{"id": u["id"], "email": u["email"], "full_name": u["role"].title()} for u in USERS.values()]

    # -- filtering ------------------------------------------------------
    @staticmethod
    def _matches(row: dict[str, Any], params: dict[str, Any]) -> bool:
        for key, raw in params.items():
            if key in {"select", "order", "or", "and", "limit"} or "." in key:
                continue
            value = str(raw)
            if value.startswith("eq."):
                if str(row.get(key)).lower() != value[3:].lower():
                    return False
            elif value in ("is.true", "is.false"):
                if bool(row.get(key)) != (value == "is.true"):
                    return False
            elif value.startswith("in.("):
                options = value[4:-1].split(",")
                if str(row.get(key)) not in options:
                    return False
        return True

    # -- PostgREST surface ---------------------------------------------
    async def select(self, table, token, params=None, *, count=False, offset=None, limit=None):
        rows = [copy.deepcopy(r) for r in self.tables.get(table, []) if self._matches(r, dict(params or {}))]
        total = len(rows)
        if limit is not None:
            start = offset or 0
            rows = rows[start : start + limit]
        return rows, (total if count else None)

    async def select_one(self, table, token, params):
        rows, _ = await self.select(table, token, params)
        return rows[0] if rows else None

    async def insert(self, table, token, data, *, select="*"):
        items = data if isinstance(data, list) else [data]
        created = []
        for item in items:
            row = {"id": str(uuid.uuid4()), "status": "pending", **item}
            if table == "auctions":
                row["status"] = "open"
            for col in UNIQUE_COLUMNS:
                if col in row and any(r.get(col) == row[col] for r in self.tables.get(table, [])):
                    raise ConflictError("duplicate key value violates unique constraint")
            self.tables.setdefault(table, []).append(row)
            created.append(copy.deepcopy(row))
        return created

    async def update(self, table, token, match, data):
        updated = []
        for row in self.tables.get(table, []):
            if self._matches(row, dict(match)):
                row.update(data)
                updated.append(copy.deepcopy(row))
        return updated

    async def delete(self, table, token, match):
        rows = self.tables.get(table, [])
        gone = [r for r in rows if self._matches(r, dict(match))]
        self.tables[table] = [r for r in rows if r not in gone]
        return copy.deepcopy(gone)

    async def rpc(self, function, token, args=None):
        self.rpc_calls.append((function, args or {}))
        if function == "update_collection":
            for row in self.tables.get("collections", []):
                if row["id"] == args["p_collection"]:
                    if args.get("p_status"):
                        row["status"] = {"cancelled": "rejected"}.get(args["p_status"], args["p_status"])
                    if args.get("p_amount_paise"):
                        row["amount_paise"] = args["p_amount_paise"]
        if function == "verify_collection":
            for row in self.tables.get("collections", []):
                if row["id"] == args["p_collection"]:
                    row["status"] = "received"
        return self.rpc_results.get(function, {})

    async def get_user(self, token):
        user = USERS.get(token)
        if not user:
            raise AuthenticationError("Invalid session")
        return {"id": user["id"], "email": user["email"], "user_metadata": {}}


@pytest.fixture
def fake_db() -> FakeSupabase:
    return FakeSupabase()


@pytest.fixture
def client(fake_db: FakeSupabase):
    security._cache.clear()

    async def _override():
        yield fake_db

    app.dependency_overrides[get_db] = _override
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def headers(token: str = "admin-token", festival: str = FESTIVAL_ID, **extra: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}", "X-Festival-Id": festival, **extra}
