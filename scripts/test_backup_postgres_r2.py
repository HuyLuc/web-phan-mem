"""Real Fernet/gzip and temporary files; mocked pg_dump/psql/S3 only."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch, MagicMock

from cryptography.fernet import Fernet
import backup_postgres_r2 as backup
import restore_postgres as restore


class BackupSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.key = Fernet.generate_key().decode()
        for context in (patch.object(backup, "BACKUP_DIR", self.directory),
                        patch.dict(os.environ, {"BACKUP_ENCRYPTION_KEY": self.key}),
                        patch.multiple(backup, R2_ENDPOINT="", R2_ACCESS_KEY="", R2_SECRET_KEY="")):
            context.start()
            self.addCleanup(context.stop)

    def make_backup(self, sql=b"CREATE TABLE demo (id integer);\n"):
        def dump(command, **kwargs):
            self.assertEqual(command[0], str(self.directory / "PostgreSQL Tools" / "pg_dump.cmd"))
            self.assertIn("--no-password", command)
            self.assertNotIn("BACKUP_ENCRYPTION_KEY", kwargs["env"])
            Path(command[command.index("-f") + 1]).write_bytes(sql)
        with patch.object(backup.shutil, "which", return_value=str(self.directory / "PostgreSQL Tools" / "pg_dump.cmd")), patch.object(backup.subprocess, "run", side_effect=dump):
            return backup.create_backup()

    def run_restore(self, path):
        restore.restore_backup(path, host="localhost", port=5433, database="isolated_test", user="qa", confirm=True)

    def test_roundtrip_encryption_and_restore_input(self):
        sql = b"CREATE TABLE demo (id integer);\n"
        path = self.make_backup(sql)
        self.assertNotIn(sql, path.read_bytes())
        self.assertEqual(backup.decrypt_backup(path), sql)
        self.assertEqual(list(self.directory.iterdir()), [path])
        resolved_psql = str(self.directory / "PostgreSQL Tools" / "psql.cmd")
        with patch.object(restore.shutil, "which", return_value=resolved_psql), patch.object(restore.subprocess, "run") as run:
            self.run_restore(path)
        self.assertEqual(run.call_args.args[0][0], resolved_psql)
        self.assertEqual(run.call_args.kwargs["input"], sql)
        self.assertIn("--single-transaction", run.call_args.args[0])
        self.assertIn("ON_ERROR_STOP=on", run.call_args.args[0])
        self.assertNotIn("BACKUP_ENCRYPTION_KEY", run.call_args.kwargs["env"])

    def test_missing_or_invalid_key_before_dump(self):
        for value in (None, "bad-key"):
            with self.subTest(value=value), patch.dict(os.environ, {}, clear=True), patch.object(backup.subprocess, "run") as run:
                if value is not None:
                    os.environ["BACKUP_ENCRYPTION_KEY"] = value
                with self.assertRaises(RuntimeError):
                    backup.create_backup()
                run.assert_not_called()
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_wrong_key_prevents_psql(self):
        path = self.make_backup()
        with patch.dict(os.environ, {"BACKUP_ENCRYPTION_KEY": Fernet.generate_key().decode()}), patch.object(restore.subprocess, "run") as run:
            with self.assertRaises(RuntimeError):
                self.run_restore(path)
            run.assert_not_called()

    def test_tampered_truncated_and_bad_header_prevent_psql(self):
        path = self.make_backup()
        original = path.read_bytes()
        changed = bytearray(original)
        changed[-10] ^= 1
        for content in (bytes(changed), original[:-20], b"WRONG" + original):
            with self.subTest(length=len(content)), patch.object(restore.subprocess, "run") as run:
                path.write_bytes(content)
                with self.assertRaises(RuntimeError):
                    self.run_restore(path)
                run.assert_not_called()

    def test_missing_key_restore_prevents_psql(self):
        path = self.make_backup()
        with patch.dict(os.environ, {}, clear=True), patch.object(restore.subprocess, "run") as run:
            with self.assertRaises(RuntimeError):
                self.run_restore(path)
            run.assert_not_called()

    def test_missing_pg_dump_no_fake_backup(self):
        with patch.object(backup.shutil, "which", return_value=None):
            with self.assertRaises(RuntimeError):
                backup.create_backup()
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_failed_dump_cleans_plaintext_and_hides_stderr(self):
        def fail(command, **kwargs):
            Path(command[command.index("-f") + 1]).write_text("partial")
            raise subprocess.CalledProcessError(1, command, stderr="private-password")
        with patch.object(backup.shutil, "which", return_value="pg_dump"), patch.object(backup.subprocess, "run", side_effect=fail):
            with self.assertRaises(RuntimeError) as result:
                backup.create_backup()
        self.assertNotIn("private-password", str(result.exception))
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_empty_dump_rejected(self):
        with self.assertRaises(RuntimeError):
            self.make_backup(b"")
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_encryption_failure_cleans_plaintext(self):
        encryptor = MagicMock()
        encryptor.encrypt.side_effect = RuntimeError("private")
        with patch.object(backup, "cipher", return_value=encryptor):
            with self.assertRaises(RuntimeError):
                self.make_backup()
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_failed_restore_hides_stderr(self):
        path = self.make_backup()
        with patch.object(restore.shutil, "which", return_value="psql"), patch.object(restore.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "psql", stderr="private-password")):
            with self.assertRaises(RuntimeError) as result:
                self.run_restore(path)
        self.assertNotIn("private-password", str(result.exception))

    def test_restore_requires_explicit_confirmation(self):
        with patch.object(restore.subprocess, "run") as run:
            with self.assertRaises(RuntimeError):
                restore.restore_backup(self.directory / "none", host="localhost", port=5433, database="test", user="qa")
            run.assert_not_called()

    def test_restore_missing_psql(self):
        path = self.make_backup()
        with patch.object(restore.shutil, "which", return_value=None), patch.object(restore.subprocess, "run") as run:
            with self.assertRaises(RuntimeError):
                self.run_restore(path)
            run.assert_not_called()

    def name(self, index):
        return f"db_{backup.DB_NAME}_20261208_120000_{index:06d}.sql.gz.fernet"

    def test_local_retention_keeps_exactly_latest_30_and_foreign_files(self):
        for index in range(35):
            (self.directory / self.name(index)).touch()
        foreign = self.directory / "other.sql.gz.fernet"
        foreign.touch()
        legacy = self.directory / "legacy.sql.gz"
        legacy.touch()
        backup.cleanup_old_backups()
        owned = sorted(p.name for p in self.directory.iterdir() if backup.is_backup_name(p.name))
        self.assertEqual(owned, [self.name(i) for i in range(5, 35)])
        self.assertTrue(foreign.exists())
        self.assertTrue(legacy.exists())

    def test_r2_retention_paginated_and_scoped(self):
        prefix = backup.r2_prefix()
        client = MagicMock()
        keys = [prefix + self.name(i) for i in range(35)]
        client.get_paginator.return_value.paginate.return_value = [
            {"Contents": [{"Key": key} for key in keys[:20]]},
            {"Contents": [{"Key": key} for key in keys[20:] + ["other/db.sql.gz.fernet", prefix + "legacy.sql.gz"]]}]
        backup.cleanup_r2_backups(client)
        self.assertEqual({call.kwargs["Key"] for call in client.delete_object.call_args_list}, set(keys[:5]))
        self.assertEqual(client.delete_object.call_count, 5)

    def test_r2_retention_failure_propagates(self):
        client = MagicMock()
        client.get_paginator.side_effect = RuntimeError("private")
        with self.assertRaises(RuntimeError) as result:
            backup.cleanup_r2_backups(client)
        self.assertNotIn("private", str(result.exception))

    def test_r2_delete_failure_propagates(self):
        client = MagicMock()
        client.get_paginator.return_value.paginate.return_value = [{"Contents": [
            {"Key": backup.r2_prefix() + self.name(i)} for i in range(31)]}]
        client.delete_object.side_effect = RuntimeError("private")
        with self.assertRaises(RuntimeError):
            backup.cleanup_r2_backups(client)

    def test_upload_success_precedes_retention(self):
        path = self.make_backup()
        client = MagicMock()
        with patch.multiple(backup, R2_ENDPOINT="https://example.invalid", R2_ACCESS_KEY="test", R2_SECRET_KEY="test"), patch.object(backup, "s3_client", return_value=client), patch.object(backup, "cleanup_r2_backups") as cleanup:
            self.assertTrue(backup.upload_to_r2(path))
            client.upload_file.assert_called_once()
            cleanup.assert_called_once_with(client)

    def test_upload_failure_keeps_local_and_does_not_prune(self):
        path = self.make_backup()
        client = MagicMock()
        client.upload_file.side_effect = RuntimeError("private-password")
        with patch.multiple(backup, R2_ENDPOINT="https://example.invalid", R2_ACCESS_KEY="test", R2_SECRET_KEY="test"), patch.object(backup, "s3_client", return_value=client), patch.object(backup, "cleanup_r2_backups") as cleanup:
            with self.assertRaises(RuntimeError) as result:
                backup.upload_to_r2(path)
            self.assertNotIn("private-password", str(result.exception))
            cleanup.assert_not_called()
        self.assertTrue(path.exists())

    def test_partial_r2_config_rejected(self):
        with patch.object(backup, "R2_ENDPOINT", "https://example.invalid"):
            with self.assertRaises(RuntimeError):
                backup.upload_to_r2(self.directory / "none")

    def test_required_r2_failure_does_not_cleanup_local(self):
        with patch.dict(os.environ, {"BACKUP_REQUIRE_R2": "1"}), patch.object(backup, "create_backup", return_value=self.directory / "file"), patch.object(backup, "upload_to_r2", return_value=False), patch.object(backup, "cleanup_old_backups") as cleanup:
            self.assertEqual(backup.main(), 1)
            cleanup.assert_not_called()

    def test_backup_main_failure_exit_and_no_cleanup(self):
        with patch.object(backup, "create_backup", side_effect=RuntimeError("private-key")), patch.object(backup, "cleanup_old_backups") as cleanup:
            self.assertEqual(backup.main(), 1)
            cleanup.assert_not_called()

    def test_restore_cli_wrong_key_returns_failure_without_psql(self):
        path = self.make_backup()
        args = ["restore_postgres.py", str(path), "--host", "localhost", "--port", "5433", "--database", "test", "--user", "qa", "--confirm-restore"]
        with patch.dict(os.environ, {"BACKUP_ENCRYPTION_KEY": Fernet.generate_key().decode()}), patch("sys.argv", args), patch.object(restore.subprocess, "run") as run:
            self.assertEqual(restore.main(), 1)
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
