"""Web Push encryption and VAPID, checked against independent implementations."""

import asyncio
import base64
import json

import pytest

cryptography = pytest.importorskip("cryptography")
http_ece = pytest.importorskip("http_ece")

from cryptography.hazmat.primitives import hashes, serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature  # noqa: E402

from app.services import webpush  # noqa: E402


def _raw_public(key) -> bytes:
    return key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def _browser():
    """A browser's subscription keys (what PushManager.subscribe() returns)."""
    ua = ec.generate_private_key(ec.SECP256R1())
    auth = b"0123456789abcdef"
    return ua, auth, webpush.Subscription("https://push.example.com/abc", webpush.b64url(_raw_public(ua)), webpush.b64url(auth))


def test_encrypted_message_decrypts_with_http_ece():
    ua, auth, sub = _browser()
    message = json.dumps({"title": "Bill approved", "body": "₹2,500 · Tent hire"}).encode()
    body = asyncio.run(webpush.encrypt(message, sub))
    # http_ece reads salt, record size and the sender key from the aes128gcm header
    plain = http_ece.decrypt(body, private_key=ua, auth_secret=auth, version="aes128gcm")
    assert plain == message


def test_each_message_uses_a_fresh_key_and_salt():
    _, _, sub = _browser()
    a = asyncio.run(webpush.encrypt(b"hi", sub))
    b = asyncio.run(webpush.encrypt(b"hi", sub))
    assert a[:16] != b[:16] and a != b


def test_rejects_bad_keys_and_long_messages():
    _, _, sub = _browser()
    with pytest.raises(ValueError):
        asyncio.run(webpush.encrypt(b"x", webpush.Subscription(sub.endpoint, "AAAA", sub.auth)))
    with pytest.raises(ValueError):
        asyncio.run(webpush.encrypt(b"x" * 5000, sub))


def test_vapid_header_is_a_valid_es256_jwt():
    server = ec.generate_private_key(ec.SECP256R1())
    public = webpush.b64url(_raw_public(server))
    private = webpush.b64url(server.private_numbers().private_value.to_bytes(32, "big"))
    header = asyncio.run(
        webpush.vapid_header("https://fcm.googleapis.com/fcm/send/xyz", public, private, "https://chanda-book.example", now=1_000_000)
    )
    assert header.startswith("vapid t=") and header.endswith(f", k={public}")
    token = header[len("vapid t=") : header.index(", k=")]
    h, c, s = token.split(".")
    assert json.loads(base64.urlsafe_b64decode(h + "==")) == {"typ": "JWT", "alg": "ES256"}
    claims = json.loads(base64.urlsafe_b64decode(c + "=="))
    assert claims == {"aud": "https://fcm.googleapis.com", "exp": 1_000_000 + 12 * 3600, "sub": "https://chanda-book.example"}
    sig = webpush.unb64url(s)
    assert len(sig) == 64
    der = encode_dss_signature(int.from_bytes(sig[:32], "big"), int.from_bytes(sig[32:], "big"))
    server.public_key().verify(der, f"{h}.{c}".encode(), ec.ECDSA(hashes.SHA256()))  # raises if invalid
