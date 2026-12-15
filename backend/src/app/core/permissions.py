"""Permission codes shared with the database (see migration 002).

The database is the final authority (RLS + RPC checks). The API checks the
same permissions first so users get a clear 403 before any work is done.
"""

from __future__ import annotations

from enum import Enum


class Permission(str, Enum):
    COLLECTIONS_CREATE = "collections.create"
    COLLECTIONS_VERIFY = "collections.verify"
    DONORS_MANAGE = "donors.manage"
    AUCTIONS_MANAGE = "auctions.manage"
    AUCTIONS_BID = "auctions.bid"
    EXPENSES_CREATE = "expenses.create"
    EXPENSES_APPROVE = "expenses.approve"
    EXPENSES_PAY = "expenses.pay"
    TRANSACTIONS_REVERSE = "transactions.reverse"
    REPORTS_EXPORT = "reports.export"
    MEMBERS_MANAGE = "members.manage"
    SETTINGS_MANAGE = "settings.manage"
    AUDIT_VIEW = "audit.view"


ALL_PERMISSIONS: list[str] = [p.value for p in Permission]
WILDCARD = "*"


def has_permission(granted: list[str] | set[str], permission: Permission | str) -> bool:
    value = permission.value if isinstance(permission, Permission) else permission
    return WILDCARD in granted or value in granted


def expand(granted: list[str]) -> list[str]:
    """Return the concrete permission list (expands the admin wildcard)."""
    return list(ALL_PERMISSIONS) if WILDCARD in granted else [p for p in granted if p in ALL_PERMISSIONS]
