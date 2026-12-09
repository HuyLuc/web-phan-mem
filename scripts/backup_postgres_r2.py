"""Authenticated encrypted PostgreSQL backups; no .env loading or fake dumps."""
import gzip
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

BACKUP_DIR = Path(os.getenv("BACKUP_DIR", "/tmp/db_backups"))
RETENTION_COUNT = 30
DB_HOST = os.getenv("POSTGRES_HOST", "localhost")
DB_PORT = os.getenv("POSTGRES_PORT", "5432")
DB_NAME = os.getenv("POSTGRES_DB", "storefront")
DB_USER = os.getenv("POSTGRES_USER", "storefront")
DB_PASSWORD = os.getenv("POSTGRES_PASSWORD", "")
R2_BUCKET = os.getenv("R2_BACKUP_BUCKET", "software-backups")
R2_ENDPOINT = os.getenv("R2_ENDPOINT_URL", "")
R2_ACCESS_KEY = os.getenv("R2_ACCESS_KEY_ID", "")
R2_SECRET_KEY = os.getenv("R2_SECRET_ACCESS_KEY", "")
MAGIC = b"SOFTWARE-PG-BACKUP-v1\n"


def cipher() -> Fernet:
    try:
        return Fernet(os.environ["BACKUP_ENCRYPTION_KEY"].encode("ascii"))
    except (KeyError, ValueError, UnicodeError):
        raise RuntimeError("BACKUP_ENCRYPTION_KEY thieu hoac khong hop le.") from None


def database_namespace() -> str:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", DB_NAME):
        raise RuntimeError("POSTGRES_DB chi ho tro chu, so, gach ngang va gach duoi.")
    return f"db_{DB_NAME}_"


def is_backup_name(name: str) -> bool:
    return bool(re.fullmatch(re.escape(database_namespace()) + r"\d{8}_\d{6}_\d{6}\.sql\.gz\.fernet", name))


def create_backup() -> Path:
    encryptor = cipher()  # Fail before pg_dump or creating plaintext.
    namespace = database_namespace()
    pg_dump = shutil.which("pg_dump")
    if not pg_dump:
        raise RuntimeError("Khong tim thay pg_dump; khong tao backup gia.")
    BACKUP_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
    destination = BACKUP_DIR / f"{namespace}{stamp}.sql.gz.fernet"
    env = os.environ.copy()
    env.pop("BACKUP_ENCRYPTION_KEY", None)
    if DB_PASSWORD:
        env["PGPASSWORD"] = DB_PASSWORD
    # Private temporary directory is removed even when pg_dump/encryption fails.
    try:
        with tempfile.TemporaryDirectory(prefix="pgdump-", dir=BACKUP_DIR) as temp:
            raw = Path(temp) / "dump.sql"
            command = [pg_dump, "--no-password", "-h", DB_HOST, "-p", str(DB_PORT),
                       "-U", DB_USER, "-F", "p", "--clean", "--if-exists",
                       "--no-owner", "--no-privileges", "-f", str(raw), "--dbname", DB_NAME]
            subprocess.run(command, env=env, check=True, capture_output=True, timeout=600)
            if not raw.is_file() or raw.stat().st_size == 0:
                raise RuntimeError("empty dump")
            payload = MAGIC + encryptor.encrypt(gzip.compress(raw.read_bytes()))
            pending = Path(temp) / "encrypted.pending"
            pending.write_bytes(payload)
            pending.chmod(0o600)
            os.replace(pending, destination)
    except Exception:
        raise RuntimeError("Tao backup that bai; khong co ban backup moi hop le.") from None
    return destination


def decrypt_backup(path: Path) -> bytes:
    decryptor = cipher()
    try:
        content = path.read_bytes()
        if not content.startswith(MAGIC):
            raise ValueError("unknown backup format")
        # Authenticate the entire token before decompressing or calling psql.
        sql = gzip.decompress(decryptor.decrypt(content[len(MAGIC):]))
        if not sql:
            raise ValueError("empty dump")
        return sql
    except (OSError, ValueError, InvalidToken, EOFError):
        raise RuntimeError("Backup khong hop le, bi sua hoac sai khoa; chua restore.") from None


def s3_client():
    try:
        import boto3
        from botocore.config import Config
        return boto3.client("s3", endpoint_url=R2_ENDPOINT,
                            aws_access_key_id=R2_ACCESS_KEY,
                            aws_secret_access_key=R2_SECRET_KEY,
                            config=Config(signature_version="s3v4"))
    except Exception:
        raise RuntimeError("Khong tao duoc R2 client; kiem tra boto3 va cau hinh.") from None


def r2_prefix() -> str:
    database_namespace()
    return f"database_backups/{DB_NAME}/"


def cleanup_r2_backups(client):
    """Keep latest 30 owned objects across all paginated responses; no foreign keys."""
    prefix = r2_prefix()
    try:
        objects = []
        for page in client.get_paginator("list_objects_v2").paginate(Bucket=R2_BUCKET, Prefix=prefix):
            for entry in page.get("Contents", []):
                key = entry["Key"]
                if key.startswith(prefix) and is_backup_name(key[len(prefix):]):
                    objects.append(key)
        for key in sorted(set(objects), reverse=True)[RETENTION_COUNT:]:
            client.delete_object(Bucket=R2_BUCKET, Key=key)
    except Exception:
        raise RuntimeError("Retention R2 that bai; can kiem tra truoc khi bao hoan tat.") from None


def upload_to_r2(file_path: Path) -> bool:
    if not any((R2_ACCESS_KEY, R2_SECRET_KEY, R2_ENDPOINT)):
        return False
    if not all((R2_ACCESS_KEY, R2_SECRET_KEY, R2_ENDPOINT)):
        raise RuntimeError("Cau hinh R2 chua day du.")
    # Verify authentication before uploading; never send arbitrary/plaintext input.
    decrypt_backup(file_path)
    if not is_backup_name(file_path.name):
        raise RuntimeError("Ten backup khong hop le.")
    client = s3_client()
    try:
        client.upload_file(str(file_path), R2_BUCKET, r2_prefix() + file_path.name)
    except Exception:
        raise RuntimeError("Upload R2 that bai; giu backup local de thu lai.") from None
    cleanup_r2_backups(client)  # Only prune once upload has succeeded.
    return True


def cleanup_old_backups():
    candidates = [p for p in BACKUP_DIR.iterdir() if p.is_file() and not p.is_symlink() and is_backup_name(p.name)]
    for path in sorted(candidates, key=lambda p: p.name, reverse=True)[RETENTION_COUNT:]:
        path.unlink()


def main() -> int:
    try:
        path = create_backup()
        uploaded = upload_to_r2(path)
        if os.getenv("BACKUP_REQUIRE_R2", "0") == "1" and not uploaded:
            raise RuntimeError("Bat buoc R2 nhung chua cau hinh; backup ma hoa van giu local.")
        cleanup_old_backups()
        print("Backup ma hoa hoan tat: " + ("local va R2." if uploaded else "chi local; chua upload R2."))
        return 0
    except Exception:
        print("Backup that bai; kiem tra khoa, cong cu va cau hinh. Khong bao hoan tat.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
