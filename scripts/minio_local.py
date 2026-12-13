"""Configure and verify local Docker MinIO without printing credentials or signed URLs."""
import argparse
import hashlib
import secrets
import sys
from pathlib import Path
from uuid import uuid4

import boto3
import requests
from botocore.config import Config
from botocore.exceptions import ClientError
from dotenv import dotenv_values, set_key

ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ".env"


def configure():
    if not ENV_FILE.exists():
        raise RuntimeError("Create the project .env with scripts/init-dev.ps1 first.")
    values = dotenv_values(ENV_FILE)
    if values.get("APP_ENV", "development") != "development":
        raise RuntimeError("Local MinIO setup only supports APP_ENV=development.")
    api_port = int(values.get("MINIO_API_PORT") or "9000")
    console_port = int(values.get("MINIO_CONSOLE_PORT") or "9001")
    if not (1 <= api_port <= 65535 and 1 <= console_port <= 65535) or api_port == console_port:
        raise RuntimeError("MINIO_API_PORT and MINIO_CONSOLE_PORT must be distinct valid ports.")
    username = values.get("MINIO_ROOT_USER") or "storefront-local"
    password = values.get("MINIO_ROOT_PASSWORD") or secrets.token_hex(32)
    origins = {"http://localhost:5173", "http://127.0.0.1:5173"}
    from urllib.parse import urlsplit
    frontend = urlsplit(values.get("FRONTEND_URL") or "http://localhost:5173")
    if frontend.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise RuntimeError("FRONTEND_URL must be local for this setup.")
    origins.add(f"{frontend.scheme}://{frontend.netloc}")
    updates = {
        "MINIO_ROOT_USER": username,
        "MINIO_ROOT_PASSWORD": password,
        "MINIO_API_PORT": str(api_port),
        "MINIO_CONSOLE_PORT": str(console_port),
        "MINIO_CORS_ORIGINS": ",".join(sorted(origins)),
        "R2_ENDPOINT_URL": f"http://127.0.0.1:{api_port}",
        "R2_REGION": "us-east-1",
        "R2_ACCESS_KEY_ID": username,
        "R2_SECRET_ACCESS_KEY": password,
        "R2_BUCKET_NAME": "software-releases",
        "R2_BACKUP_BUCKET": "software-backups",
    }
    for key, value in updates.items():
        set_key(ENV_FILE, key, value, quote_mode="never")
    print("[OK] Updated local storage settings in .env; other settings preserved.")
    print(f"[INFO] Console: http://127.0.0.1:{console_port} (credentials in .env).")


def local_settings():
    sys.path.insert(0, str(ROOT / "backend"))
    from app.config import get_settings
    settings = get_settings()
    from urllib.parse import urlsplit
    endpoint = str(settings.r2_endpoint_url or "").rstrip("/")
    if settings.app_env != "development" or urlsplit(endpoint).hostname not in ("localhost", "127.0.0.1", "::1"):
        raise RuntimeError("Refusing to initialize or test non-local storage.")
    return settings, endpoint


def client_for(settings, endpoint):
    return boto3.client(
        "s3", endpoint_url=endpoint, region_name=settings.r2_region,
        aws_access_key_id=settings.r2_access_key_id,
        aws_secret_access_key=settings.r2_secret_access_key,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                      connect_timeout=5, read_timeout=15, retries={"max_attempts": 2}),
    )


def initialize():
    settings, endpoint = local_settings()
    client = client_for(settings, endpoint)
    values = dotenv_values(ENV_FILE)
    for bucket in (settings.r2_bucket_name, values.get("R2_BACKUP_BUCKET", "software-backups")):
        try:
            client.head_bucket(Bucket=bucket)
        except ClientError as error:
            if error.response["Error"]["Code"] not in ("404", "NoSuchBucket", "NotFound"):
                raise
            client.create_bucket(Bucket=bucket)
        # New buckets are private by default. Never grant anonymous permissions.
        print(f"[OK] Bucket ready: {bucket}")


def check():
    settings, endpoint = local_settings()
    from app.storage import presign
    client = client_for(settings, endpoint)
    key = f"local-checks/{uuid4().hex}/roundtrip.bin"
    payload = b"Storefront local MinIO verification\n" + secrets.token_bytes(256)
    http = requests.Session()
    http.trust_env = False
    try:
        upload_url = presign(key, upload=True)
        download_url = presign(key)
        origin = str(settings.frontend_url).rstrip("/")
        preflight = http.options(upload_url, headers={
            "Origin": origin, "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "content-type",
        }, timeout=15)
        if preflight.status_code >= 400 or preflight.headers.get("Access-Control-Allow-Origin") != origin:
            raise RuntimeError("CORS preflight did not allow the frontend origin.")
        if "PUT" not in preflight.headers.get("Access-Control-Allow-Methods", ""):
            raise RuntimeError("CORS preflight did not allow PUT.")
        uploaded = http.put(upload_url, data=payload, headers={"Origin": origin}, timeout=15)
        if uploaded.status_code != 200 or uploaded.headers.get("Access-Control-Allow-Origin") != origin:
            raise RuntimeError("Signed upload or upload CORS check failed.")
        downloaded = http.get(download_url, headers={"Origin": origin}, timeout=15)
        if downloaded.status_code != 200 or hashlib.sha256(downloaded.content).digest() != hashlib.sha256(payload).digest():
            raise RuntimeError("Signed download checksum mismatch.")
        if downloaded.headers.get("Access-Control-Allow-Origin") != origin:
            raise RuntimeError("Download CORS check failed.")
        anonymous = http.get(f"{endpoint}/{settings.r2_bucket_name}/{key}", timeout=15)
        if anonymous.status_code != 403:
            raise RuntimeError("Bucket must reject anonymous downloads.")
        denied = http.options(upload_url, headers={
            "Origin": "https://untrusted.example.invalid", "Access-Control-Request-Method": "PUT",
        }, timeout=15)
        if denied.headers.get("Access-Control-Allow-Origin") in ("*", "https://untrusted.example.invalid"):
            raise RuntimeError("CORS unexpectedly allowed an unconfigured origin.")
        print("[OK] Backend signed PUT/GET, SHA-256, browser CORS and private bucket verified.")
    finally:
        http.close()
        client.delete_object(Bucket=settings.r2_bucket_name, Key=key)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("configure", "init", "check"))
    action = parser.parse_args().action
    try:
        {"configure": configure, "init": initialize, "check": check}[action]()
    except Exception as error:
        # Requests/botocore exceptions may embed a signed URL or credentials.
        message = str(error) if type(error) is RuntimeError else type(error).__name__
        print(f"[ERROR] {message}", file=sys.stderr)
        sys.exit(1)
