import base64
import json
import os
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519

# Đọc Private Key từ biến môi trường hoặc sinh ngẫu nhiên khi chạy
_ENV_KEY = os.environ.get("ED25519_PRIVATE_KEY_HEX")
if _ENV_KEY:
    try:
        _PRIVATE_KEY = ed25519.Ed25519PrivateKey.from_private_bytes(bytes.fromhex(_ENV_KEY))
    except Exception:
        _PRIVATE_KEY = ed25519.Ed25519PrivateKey.generate()
else:
    _PRIVATE_KEY = ed25519.Ed25519PrivateKey.generate()

_PUBLIC_KEY = _PRIVATE_KEY.public_key()


def get_public_key_bytes() -> bytes:
    """Trả về raw 32 bytes của Public Key Ed25519."""
    return _PUBLIC_KEY.public_bytes(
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
    signature = _PRIVATE_KEY.sign(payload_json)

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

        _PUBLIC_KEY.verify(signature_bytes, payload_bytes)
        return json.loads(payload_bytes.decode("utf-8"))
    except (InvalidSignature, Exception):
        return None
