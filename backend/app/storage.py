"""Offline S3 SigV4 signing; generating a URL makes no network request."""
from functools import lru_cache
from urllib.parse import urlsplit

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError
from fastapi import HTTPException

from .config import get_settings


def validate_object_key(key: str) -> str:
    if not key or key.startswith("/") or "\\" in key or any(part in (".", "..", "") for part in key.split("/")) or any(ord(c) < 32 for c in key):
        raise HTTPException(422, "Đường dẫn lưu trữ không hợp lệ.")
    return key


@lru_cache(maxsize=4)
def _client(endpoint, access_key, secret_key, region):
    return boto3.client("s3", endpoint_url=endpoint, aws_access_key_id=access_key,
                        aws_secret_access_key=secret_key, region_name=region,
                        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}))


def presign(key: str, *, upload: bool = False) -> str:
    key = validate_object_key(key)
    settings = get_settings()
    endpoint = str(settings.r2_endpoint_url).rstrip("/") if settings.r2_endpoint_url else (
        f"https://{settings.r2_account_id}.r2.cloudflarestorage.com" if settings.r2_account_id else None
    )
    if not all((endpoint, settings.r2_bucket_name, settings.r2_access_key_id, settings.r2_secret_access_key)):
        raise HTTPException(503, "Chưa cấu hình lưu trữ S3 (R2/MinIO).")
    parsed = urlsplit(endpoint)
    local_development = settings.app_env in ("development", "test") and parsed.hostname in ("localhost", "127.0.0.1", "::1")
    if parsed.scheme != "https" and not (parsed.scheme == "http" and local_development):
        raise HTTPException(503, "Lưu trữ yêu cầu HTTPS.")
    try:
        client = _client(endpoint, settings.r2_access_key_id, settings.r2_secret_access_key, settings.r2_region)
        return client.generate_presigned_url(
            "put_object" if upload else "get_object",
            Params={"Bucket": settings.r2_bucket_name, "Key": key},
            ExpiresIn=3600 if upload else 600,
            HttpMethod="PUT" if upload else "GET",
        )
    except (BotoCoreError, ValueError):
        raise HTTPException(503, "Không thể ký URL lưu trữ.") from None
