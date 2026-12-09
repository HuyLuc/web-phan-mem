import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path


def test_migration_roundtrip_and_empty_reminder_cli(tmp_path, monkeypatch):
    from alembic import command
    from alembic.config import Config
    from app.config import get_settings
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{tmp_path.as_posix()}/migration.db")
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("EMAIL_PROVIDER", "disabled")
    get_settings.cache_clear()
    try:
        cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        command.upgrade(cfg, "head")
        command.check(cfg)
        result = subprocess.run([sys.executable, "-m", "app.cli", "remind-expiring-licenses"],
            cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True, check=False)
        assert result.returncode == 0, result.stderr
        assert json.loads(result.stdout)["reminded_count"] == 0
        command.downgrade(cfg, "base")
        command.upgrade(cfg, "head")
        command.check(cfg)
    finally:
        get_settings.cache_clear()
