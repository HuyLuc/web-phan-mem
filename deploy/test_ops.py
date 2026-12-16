import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import novix_ops as ops


class OpsTests(unittest.TestCase):
    def test_retention_protects_recent_current_and_unmanaged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            names = [root / f'ci-170000000{i}-012345abcdef' for i in range(8)]
            now = time.time()
            for p in names + [root / "manual"]:
                p.mkdir()
                os.utime(p, (now - 800000, now - 800000))
            os.utime(names[2], (now, now))
            if os.name == 'posix':
                (root / 'ci-1600000000-012345abcdef').symlink_to(names[1])
            self.assertEqual(list(ops.expired_dirs(root, 5, {names[0]}, now)), [names[1]])

    def test_telegram_disabled_without_configuration(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ops, 'OPS', Path(tmp)), \
                patch.object(ops.urllib.request, 'urlopen') as send:
            self.assertFalse(ops.telegram('test'))
            send.assert_not_called()

    def test_alert_suppression_and_recovery(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ops, 'OPS', Path(tmp)), \
                patch.object(ops, 'issues', side_effect=[['disk'], ['disk'], [], []]), \
                patch.object(ops, 'publish_status', side_effect=OSError), \
                patch.object(ops, 'telegram', return_value=True) as send:
            for _ in range(4):
                ops.monitor()
            self.assertEqual(send.call_count, 2)
            self.assertIn('bình thường', send.call_args.args[0])

    @unittest.skipUnless(os.name == 'posix', 'Unix key permissions')
    def test_backup_roundtrip_and_tamper(self):
        from cryptography.fernet import Fernet, InvalidToken
        with tempfile.TemporaryDirectory() as tmp, patch.object(ops, 'OPS', Path(tmp)), \
                patch.object(ops, 'DAILY', Path(tmp) / 'daily'), patch.object(ops, 'KEY', Path(tmp) / 'key'):
            ops.KEY.write_bytes(Fernet.generate_key())
            ops.KEY.chmod(0o600)
            data = b'PGDMP' + b'a' * 2000
            with patch.object(ops, 'run', side_effect=[data, b'ok']):
                ops.backup()
            path = ops.dumps()[0]
            self.assertEqual(ops.decrypt(path), data)
            path.write_bytes(path.read_bytes()[:-10])
            with self.assertRaises(InvalidToken):
                ops.decrypt(path)
