import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID


def test_timestamp_migration_backfills_legacy_rows_and_roundtrips(tmp_path, monkeypatch):
    from alembic import command
    from alembic.config import Config
    from app.config import get_settings
    path = tmp_path / "legacy-releases.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{path.as_posix()}")
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    product_id, published_id, draft_id = [UUID(int=i).hex for i in (1, 2, 3)]
    known = "2020-01-02 03:04:05"
    def old_state(connection):
        return (
            connection.execute("SELECT id,product_id,version,changelog_md,is_published,published_at FROM releases ORDER BY id").fetchall(),
            connection.execute("SELECT id,release_id,platform,file_type,r2_object_key,file_size_bytes,sha256_hash,tauri_signature FROM release_assets ORDER BY id").fetchall(),
        )
    try:
        command.upgrade(cfg, "0004_audit_and_license_reminders")
        with sqlite3.connect(path) as connection:
            connection.execute("INSERT INTO products (id,slug,name,short_description,content_md,is_free,status) VALUES (?,?,?,?,?,?,?)", (product_id, "legacy", "Legacy", "", "", 0, "published"))
            for rid, version, published, date in [(published_id, "1.0.0", 1, known), (draft_id, "2.0.0", 0, None), (UUID(int=8).hex, "0.9.0", 1, None)]:
                connection.execute("INSERT INTO releases (id,product_id,version,changelog_md,is_published,published_at) VALUES (?,?,?,?,?,?)", (rid, product_id, version, "Legacy notes", published, date))
            for aid, rid in [(4, published_id), (5, draft_id)]:
                connection.execute("INSERT INTO release_assets (id,release_id,platform,file_type,r2_object_key,file_size_bytes,sha256_hash) VALUES (?,?,?,?,?,?,?)", (UUID(int=aid).hex, rid, "windows-x86_64", "installer", "releases/legacy/setup.exe", 123, "a"*64))
            original = old_state(connection)
        before = datetime.now(timezone.utc).replace(microsecond=0)
        command.upgrade(cfg, "head")
        after = datetime.now(timezone.utc)
        command.check(cfg)
        with sqlite3.connect(path) as connection:
            assert old_state(connection) == original
            release_times = dict(connection.execute("SELECT id,created_at FROM releases"))
            assert datetime.fromisoformat(release_times[published_id]) == datetime.fromisoformat(known)
            inferred = datetime.fromisoformat(release_times[draft_id]).replace(tzinfo=timezone.utc)
            assert before <= inferred <= after
            legacy_unknown = datetime.fromisoformat(release_times[UUID(int=8).hex]).replace(tzinfo=timezone.utc)
            assert before <= legacy_unknown <= after
            assert connection.execute("SELECT is_published,published_at FROM releases WHERE id=?", (draft_id,)).fetchone() == (0, None)
            for rid, created in connection.execute("SELECT release_id,created_at FROM release_assets"):
                assert created == release_times[rid]
            for table in ("releases", "release_assets"):
                column = next(row for row in connection.execute(f"PRAGMA table_info({table})") if row[1] == "created_at")
                assert column[3] == 1 and "CURRENT_TIMESTAMP" in column[4]
            # New raw INSERTs also receive the default; no ORM timestamp injection is required.
            new_id = UUID(int=6).hex
            connection.execute("INSERT INTO releases (id,product_id,version,changelog_md,is_published) VALUES (?,?,?,?,?)", (new_id, product_id, "3.0.0", "New draft", 0))
            connection.execute("INSERT INTO release_assets (id,release_id,platform,file_type,r2_object_key,file_size_bytes,sha256_hash) VALUES (?,?,?,?,?,?,?)", (UUID(int=7).hex, new_id, "windows-x86_64", "installer", "releases/new/setup.exe", 456, "b"*64))
            assert connection.execute("SELECT created_at FROM releases WHERE id=?", (new_id,)).fetchone()[0]
            assert connection.execute("SELECT created_at FROM release_assets WHERE release_id=?", (new_id,)).fetchone()[0]
            preserved = old_state(connection)
        command.downgrade(cfg, "0004_audit_and_license_reminders")
        with sqlite3.connect(path) as connection:
            assert old_state(connection) == preserved
            for table in ("releases", "release_assets"):
                assert "created_at" not in [row[1] for row in connection.execute(f"PRAGMA table_info({table})")]
        command.upgrade(cfg, "head")
        command.check(cfg)
        with sqlite3.connect(path) as connection:
            assert old_state(connection) == preserved
    finally:
        get_settings.cache_clear()
