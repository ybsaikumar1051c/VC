"""WhatsApp Business Cloud API: template mapping and send requests."""

from __future__ import annotations

import re

from pydantic import BaseModel, Field, field_validator

# App message kinds that can be sent through the API (same as the click-to-chat ones).
API_KINDS = {"thank_you", "pending", "festival", "auction", "auction_won", "event", "custom"}
# Values the app can put into a template's {{1}}, {{2}}… (see frontend PLACEHOLDERS).
API_PARAMS = {"name", "amount", "festival", "receipt", "item", "bid", "event", "date", "time", "place", "upi", "signature"}

TEMPLATE_NAME_RE = re.compile(r"^[a-z0-9_]{1,512}$")
LANGUAGE_RE = re.compile(r"^[a-z]{2,3}(_[A-Z]{2})?$")


class TemplateMapping(BaseModel):
    """Which approved Meta template an app message uses."""

    name: str = Field(min_length=1, max_length=512)
    language: str = Field(default="en", min_length=2, max_length=15)
    params: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not TEMPLATE_NAME_RE.match(value):
            raise ValueError("Template name: small letters, numbers and _ only (as in WhatsApp Manager)")
        return value

    @field_validator("language")
    @classmethod
    def _language(cls, value: str) -> str:
        value = value.strip()
        if not LANGUAGE_RE.match(value):
            raise ValueError("Language code like en, en_US or te")
        return value

    @field_validator("params")
    @classmethod
    def _params(cls, value: list[str]) -> list[str]:
        unknown = [p for p in value if p not in API_PARAMS]
        if unknown:
            raise ValueError(f"Unknown value: {', '.join(unknown)}")
        return value


def clean_api_templates(value: dict[str, TemplateMapping] | None) -> dict[str, TemplateMapping] | None:
    if value is not None:
        unknown = set(value) - API_KINDS
        if unknown:
            raise ValueError(f"Unknown message: {', '.join(sorted(unknown))}")
    return value


class Recipient(BaseModel):
    name: str = Field(default="", max_length=160)
    phone: str = Field(min_length=6, max_length=20)
    # Values for the template, e.g. {"name": "Ravi", "amount": "₹1,116"}.
    vars: dict[str, str] = Field(default_factory=dict)

    @field_validator("vars")
    @classmethod
    def _vars(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 20:
            raise ValueError("Too many values")
        return {k: str(v)[:500] for k, v in value.items() if k in API_PARAMS}


class SendRequest(BaseModel):
    kind: str
    recipients: list[Recipient] = Field(min_length=1, max_length=100)

    @field_validator("kind")
    @classmethod
    def _kind(cls, value: str) -> str:
        if value not in API_KINDS:
            raise ValueError("Unknown message type")
        return value


class TestSendRequest(BaseModel):
    phone: str = Field(min_length=6, max_length=20)
