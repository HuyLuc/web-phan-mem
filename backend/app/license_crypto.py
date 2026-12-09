import base64
import json
from functools import lru_cache
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519
from fastapi import HTTPException

from .config import get_settings


@lru_cache(maxsize=8)
def _load_private_key(key_hex: str | None, app_env: str):
    if key_hex:
        try:
            return ed25519.Ed25519PrivateKey.from_private_bytes(bytes.fromhex(key_hex))
        except (ValueError, TypeError):
            raise HTTPException(503, "Khóa ký bản quyền không hợp lệ.") from None
    if app_env not in ("development", "test"):
        raise HTTPException(503, "Chưa cấu hình khóa ký bản quyền.")
    return ed25519.Ed25519PrivateKey.generate()


def _private_key():
    settings = get_settings()
    return _load_private_key(settings.ed25519_private_key_hex, settings.app_env)


def get_public_key_bytes() -> bytes:
    """Trả về raw 32 bytes của Public Key Ed25519."""
    return _private_key().public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )


def get_public_key_hex() -> str:
    """Trả về chuỗi hex của Public Key Ed25519."""
    return get_public_key_bytes().hex()


def sign_license_payload(payload: dict[str, Any]) -> str:
    """
    Ký payload bản quyền bằng Ed25519.
    Trả về chuỗi định dạng: <base64_payload>.<base64_signature>
    """
    payload_json = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signature = _private_key().sign(payload_json)

    b64_payload = base64.urlsafe_b64encode(payload_json).decode("utf-8").rstrip("=")
    b64_signature = base64.urlsafe_b64encode(signature).decode("utf-8").rstrip("=")

    return f"{b64_payload}.{b64_signature}"


def verify_license_payload(signed_token: str) -> dict[str, Any] | None:
    """
    Xác minh chữ ký số của token bản quyền bằng Public Key Ed25519.
    Trả về dict payload nếu hợp lệ, None nếu chữ ký bị làm giả hoặc sai format.
    """
    try:
        parts = signed_token.split(".")
        if len(parts) != 2:
            return None

        b64_payload, b64_signature = parts

        # Khôi phục padding base64
        def pad(s: str) -> bytes:
            return (s + "=" * ((4 - len(s) % 4) % 4)).encode("utf-8")

        payload_bytes = base64.urlsafe_b64decode(pad(b64_payload))
        signature_bytes = base64.urlsafe_b64decode(pad(b64_signature))

        _private_key().public_key().verify(signature_bytes, payload_bytes)
        return json.loads(payload_bytes.decode("utf-8"))
    except (InvalidSignature, Exception):
        return None
