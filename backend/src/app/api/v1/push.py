from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import CurrentUser, get_current_user
from app.database.connection import get_db
from app.database.supabase_client import SupabaseClient
from app.services import push_service

router = APIRouter(prefix="/push", tags=["notifications"])


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=40, max_length=200, pattern=r"^[A-Za-z0-9_-]+=*$")
    auth: str = Field(min_length=10, max_length=100, pattern=r"^[A-Za-z0-9_-]+=*$")


class PushSubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=12, max_length=1000, pattern=r"^https://")
    keys: PushKeys
    user_agent: str | None = Field(default=None, max_length=300)


class PushEndpoint(BaseModel):
    endpoint: str = Field(min_length=12, max_length=1000)


@router.get("/config")
async def push_config() -> dict[str, Any]:
    """Whether notifications are available, and the key browsers subscribe with."""
    return push_service.config()


@router.post("/subscribe", status_code=204)
async def subscribe(body: PushSubscriptionIn, user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)) -> None:
    await push_service.subscribe(db, user, body.endpoint, body.keys.p256dh, body.keys.auth, body.user_agent)


@router.post("/unsubscribe", status_code=204)
async def unsubscribe(body: PushEndpoint, user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)) -> None:
    await push_service.unsubscribe(db, user, body.endpoint)


@router.post("/test")
async def test(user: CurrentUser = Depends(get_current_user), db: SupabaseClient = Depends(get_db)) -> dict[str, int]:
    """Send "Notifications are on" to the signed-in user's devices."""
    return await push_service.send_test(db, user)
