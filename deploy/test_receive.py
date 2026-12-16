import io
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch, call

import receive


def bundle(name, kind=tarfile.REGTYPE):
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        for path, body in [("./index.html", b'<script src="/assets/app.js"></script>'),
                           (name, b"code")]:
            item = tarfile.TarInfo(path)
            item.size = len(body)
            if path == name:
                item.type = kind
            tar.addfile(item, io.BytesIO(body))
    data.seek(0)
    return data


class DeployTests(unittest.TestCase):
    def test_only_exact_revision(self):
        sha = "d" * 40
        self.assertEqual(receive.revision("deploy " + sha), sha)
        for command in ("", "deploy main", "deploy " + sha + " extra", "deploy " + sha + "\n"):
            with self.assertRaises(RuntimeError):
                receive.revision(command)

    def test_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp) / "dist"
            receive.receive(bundle("./assets/app.js"), dist)
            self.assertEqual((dist / "assets/app.js").read_bytes(), b"code")

    def test_invalid_artifacts(self):
        for path, kind in [("../bad", tarfile.REGTYPE), ("/bad", tarfile.REGTYPE),
                           ("assets/app.js", tarfile.SYMTYPE), (".env", tarfile.REGTYPE),
                           ("assets/other.js", tarfile.REGTYPE)]:
            with self.subTest(path=path), tempfile.TemporaryDirectory() as tmp:
                with self.assertRaises(RuntimeError):
                    receive.receive(bundle(path, kind), Path(tmp) / "dist")

    def test_restore_after_failed_verification(self):
        with patch.object(receive, "compose") as compose, patch.object(receive, "write_env") as env, \
                patch.object(receive, "switch") as switch, patch.object(receive, "verify") as verify:
            verify.side_effect = [RuntimeError("invalid"), None]
            with self.assertRaisesRegex(RuntimeError, "invalid"):
                receive.activate("old", "new", b"old", b"new")
            self.assertEqual(env.call_args_list, [call(b"new"), call(b"old")])
            self.assertEqual(switch.call_args_list, [call("new"), call("old")])
            self.assertEqual(verify.call_args_list, [call("new"), call("old")])
            self.assertEqual([c.args[0] for c in compose.call_args_list], ["new", "old"])

    def test_frontend_only_keeps_backend(self):
        with patch.object(receive, "compose") as compose, patch.object(receive, "write_env") as env, \
                patch.object(receive, "switch") as switch, patch.object(receive, "verify"):
            receive.activate("old", "new", b"same", b"same")
            compose.assert_not_called()
            env.assert_not_called()
            switch.assert_called_once_with("new")
