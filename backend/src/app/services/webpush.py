"""Web Push: encrypt a message for a browser subscription and send it.

Implements RFC 8291 (message encryption, ``aes128gcm``) and RFC 8292 (VAPID).
The crypto runs on the platform's own primitives so nothing large is added
to the Worker bundle:

* on Cloudflare Workers, the runtime's Web Crypto (``crypto.subtle``);
* elsewhere (local hosting, tests), the ``cryptography`` package.

Keys are base64url without padding: ``VAPID_PUBLIC_KEY`` is the uncompressed
P-256 point (65 bytes), ``VAPID_PRIVATE_KEY`` the private scalar (32 bytes).
"""

from __future__ import annotations

import base64
import json
import os
import struct
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

from app.core.http import IS_WORKERS, http_client

RECORD_SIZE = 4096


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def unb64url(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


@dataclass
class Subscription:
    endpoint: str
    p256dh: str  # browser's public key, base64url
    auth: str  # browser's auth secret, base64url


# --------------------------------------------------------------------------
# Crypto backends
# --------------------------------------------------------------------------
class _LocalCrypto:
    """``cryptography`` package (CPython)."""

    def __init__(self) -> None:
        from cryptography.hazmat.primitives.asymmetric import ec  # noqa: PLC0415

        self.ec = ec

    async def ephemeral(self, private_value: int | None = None) -> tuple[Any, bytes]:
        from cryptography.hazmat.primitives import serialization  # noqa: PLC0415

        key = self.ec.derive_private_key(private_value, self.ec.SECP256R1()) if private_value else self.ec.generate_private_key(self.ec.SECP256R1())
        raw = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        return key, raw

    async def ecdh(self, private_key: Any, peer_raw: bytes) -> bytes:
        peer = self.ec.EllipticCurvePublicKey.from_encoded_point(self.ec.SECP256R1(), peer_raw)
        return private_key.exchange(self.ec.ECDH(), peer)

    async def hkdf(self, salt: bytes, ikm: bytes, info: bytes, length: int) -> bytes:
        from cryptography.hazmat.primitives import hashes  # noqa: PLC0415
        from cryptography.hazmat.primitives.kdf.hkdf import HKDF  # noqa: PLC0415

        return HKDF(algorithm=hashes.SHA256(), length=length, salt=salt, info=info).derive(ikm)

    async def aes_gcm(self, key: bytes, nonce: bytes, data: bytes) -> bytes:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: PLC0415

        return AESGCM(key).encrypt(nonce, data, None)

    async def sign_es256(self, private_d: bytes, public_raw: bytes, data: bytes) -> bytes:
        from cryptography.hazmat.primitives import hashes  # noqa: PLC0415
        from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature  # noqa: PLC0415

        key = self.ec.derive_private_key(int.from_bytes(private_d, "big"), self.ec.SECP256R1())
        r, s = decode_dss_signature(key.sign(data, self.ec.ECDSA(hashes.SHA256())))
        return r.to_bytes(32, "big") + s.to_bytes(32, "big")


class _WebCrypto:
    """Cloudflare Workers: the runtime's ``crypto.subtle`` (native, async)."""

    def __init__(self) -> None:
        from js import Object, Uint8Array, crypto  # noqa: PLC0415
        from pyodide.ffi import to_js  # noqa: PLC0415

        self.subtle = crypto.subtle
        self.Uint8Array = Uint8Array
        self._to_js = to_js
        self._Object = Object

    def _obj(self, value: dict[str, Any]) -> Any:
        return self._to_js(value, dict_converter=self._Object.fromEntries)

    def _u8(self, data: bytes) -> Any:
        return self._to_js(data)

    def _bytes(self, buffer: Any) -> bytes:
        return bytes(self.Uint8Array.new(buffer).to_py())

    async def ephemeral(self, private_value: int | None = None) -> tuple[Any, bytes]:
        pair = await self.subtle.generateKey(self._obj({"name": "ECDH", "namedCurve": "P-256"}), True, self._to_js(["deriveBits"]))
        raw = self._bytes(await self.subtle.exportKey("raw", pair.publicKey))
        return pair.privateKey, raw

    async def ecdh(self, private_key: Any, peer_raw: bytes) -> bytes:
        peer = await self.subtle.importKey("raw", self._u8(peer_raw), self._obj({"name": "ECDH", "namedCurve": "P-256"}), False, self._to_js([]))
        bits = await self.subtle.deriveBits(self._obj({"name": "ECDH", "public": peer}), private_key, 256)
        return self._bytes(bits)

    async def hkdf(self, salt: bytes, ikm: bytes, info: bytes, length: int) -> bytes:
        key = await self.subtle.importKey("raw", self._u8(ikm), "HKDF", False, self._to_js(["deriveBits"]))
        bits = await self.subtle.deriveBits(
            self._obj({"name": "HKDF", "hash": "SHA-256", "salt": self._u8(salt), "info": self._u8(info)}), key, length * 8
        )
        return self._bytes(bits)

    async def aes_gcm(self, key: bytes, nonce: bytes, data: bytes) -> bytes:
        k = await self.subtle.importKey("raw", self._u8(key), "AES-GCM", False, self._to_js(["encrypt"]))
        return self._bytes(await self.subtle.encrypt(self._obj({"name": "AES-GCM", "iv": self._u8(nonce)}), k, self._u8(data)))

    async def sign_es256(self, private_d: bytes, public_raw: bytes, data: bytes) -> bytes:
        jwk = {"kty": "EC", "crv": "P-256", "x": b64url(public_raw[1:33]), "y": b64url(public_raw[33:65]), "d": b64url(private_d), "ext": True}
        key = await self.subtle.importKey("jwk", self._obj(jwk), self._obj({"name": "ECDSA", "namedCurve": "P-256"}), False, self._to_js(["sign"]))
        sig = await self.subtle.sign(self._obj({"name": "ECDSA", "hash": "SHA-256"}), key, self._u8(data))
        return self._bytes(sig)  # raw r||s, as JWT wants


_crypto: Any = None


def crypto_backend() -> Any:
    global _crypto
    if _crypto is None:
        _crypto = _WebCrypto() if IS_WORKERS else _LocalCrypto()
    return _crypto


# --------------------------------------------------------------------------
# RFC 8291: aes128gcm message encryption
# --------------------------------------------------------------------------
async def encrypt(payload: bytes, sub: Subscription, *, salt: bytes | None = None, ephemeral_private: int | None = None) -> bytes:
    """The request body for one push message (salt and key are random unless given, for tests)."""
    c = crypto_backend()
    ua_public = unb64url(sub.p256dh)
    auth_secret = unb64url(sub.auth)
    if len(ua_public) != 65 or len(auth_secret) < 16:
        raise ValueError("Bad subscription keys")
    salt = salt or os.urandom(16)
    as_private, as_public = await c.ephemeral(ephemeral_private)
    shared = await c.ecdh(as_private, ua_public)
    ikm = await c.hkdf(auth_secret, shared, b"WebPush: info\x00" + ua_public + as_public, 32)
    cek = await c.hkdf(salt, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = await c.hkdf(salt, ikm, b"Content-Encoding: nonce\x00", 12)
    if len(payload) > RECORD_SIZE - 17 - 86:
        raise ValueError("Push message too long")
    ciphertext = await c.aes_gcm(cek, nonce, payload + b"\x02")  # one (last) record
    header = salt + struct.pack(">I", RECORD_SIZE) + bytes([len(as_public)]) + as_public
    return header + ciphertext


# --------------------------------------------------------------------------
# RFC 8292: VAPID
# --------------------------------------------------------------------------
async def vapid_header(endpoint: str, public_key: str, private_key: str, subject: str, *, now: int | None = None) -> str:
    parts = urlsplit(endpoint)
    claims = {"aud": f"{parts.scheme}://{parts.netloc}", "exp": int(now or time.time()) + 12 * 3600, "sub": subject}
    signing_input = b64url(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode()) + "." + b64url(
        json.dumps(claims, separators=(",", ":")).encode()
    )
    sig = await crypto_backend().sign_es256(unb64url(private_key), unb64url(public_key), signing_input.encode())
    return f"vapid t={signing_input}.{b64url(sig)}, k={public_key}"


async def send(
    sub: Subscription, message: dict[str, Any], *, public_key: str, private_key: str, subject: str, ttl: int = 24 * 3600, urgency: str = "normal"
) -> int:
    """Send one message; returns the push service's HTTP status (404/410 = subscription gone)."""
    body = await encrypt(json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode(), sub)
    headers = {
        "Authorization": await vapid_header(sub.endpoint, public_key, private_key, subject),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        "TTL": str(ttl),
        "Urgency": urgency,
    }
    async with http_client(timeout=10.0) as client:
        resp = await client.post(sub.endpoint, content=body, headers=headers)
    return resp.status_code
