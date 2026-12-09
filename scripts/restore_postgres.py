"""Explicit target restore; authenticate and decompress before any psql execution."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys

try:
    from .backup_postgres_r2 import decrypt_backup
except ImportError:
    from backup_postgres_r2 import decrypt_backup


def restore_backup(path: Path, *, host: str, port: int, database: str, user: str, confirm: bool = False):
    if not confirm or not all((host, database, user)) or not 1 <= port <= 65535:
        raise RuntimeError("Can dich restore ro rang va --confirm-restore.")
    sql = decrypt_backup(path)
    psql = shutil.which("psql")
    if not psql:
        raise RuntimeError("Khong tim thay psql; chua restore.")
    env = os.environ.copy()
    env.pop("BACKUP_ENCRYPTION_KEY", None)
    # Use dedicated restore credentials, never silently inherit backup password.
    env.pop("PGPASSWORD", None)
    if os.getenv("RESTORE_POSTGRES_PASSWORD"):
        env["PGPASSWORD"] = os.environ["RESTORE_POSTGRES_PASSWORD"]
    command = [psql, "--no-password", "--host", host, "--port", str(port),
               "--username", user, "--dbname", database, "--set", "ON_ERROR_STOP=on",
               "--single-transaction", "--no-psqlrc"]
    try:
        subprocess.run(command, input=sql, env=env, check=True, capture_output=True, timeout=600)
    except Exception:
        raise RuntimeError("Restore that bai; kiem tra database thu nghiem. Khong bao thanh cong.") from None


def main() -> int:
    parser = argparse.ArgumentParser(description="Restore backup ma hoa vao database dich duoc chi dinh.")
    parser.add_argument("backup", type=Path)
    parser.add_argument("--host", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--database", required=True)
    parser.add_argument("--user", required=True)
    parser.add_argument("--confirm-restore", action="store_true")
    args = parser.parse_args()
    try:
        restore_backup(args.backup, host=args.host, port=args.port, database=args.database,
                       user=args.user, confirm=args.confirm_restore)
    except Exception:
        print("Restore that bai; khong xac nhan thanh cong.", file=sys.stderr)
        return 1
    print("psql restore hoan tat; can doi chieu schema/ledger va smoke test truoc khi su dung.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
