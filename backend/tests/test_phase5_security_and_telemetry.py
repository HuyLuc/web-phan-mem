import asyncio
import os
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch


class Phase5SecurityAndTelemetryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(temp.cleanup)
        from loguru import logger
        cls.addClassCleanup(logger.remove)

        cls.webhook_secret = secrets.token_hex(16)
        db_url = f"sqlite+aiosqlite:///{Path(temp.name).as_posix()}/phase5_test.db"
        env = patch.dict(os.environ, {
            "APP_ENV": "development",
            "DATABASE_URL": db_url,
            "LOG_DIR": temp.name,
            "JWT_SECRET_KEY": secrets.token_hex(32),
            "TURNSTILE_SECRET_KEY": "",
            "BANK_WEBHOOK_SECRET": cls.webhook_secret,
            "TELEGRAM_BOT_TOKEN": "123456:TEST_BOT_TOKEN",
            "TELEGRAM_CHAT_ID": "-10099887766",
        })
        env.start()
        cls.addClassCleanup(env.stop)
        from app.config import get_settings
        get_settings.cache_clear()
        cls.addClassCleanup(get_settings.cache_clear)

        subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
        from app.db import configure_db
        new_engine = configure_db(db_url)
        cls.addClassCleanup(new_engine.sync_engine.dispose)
        from app.main import app

        cls.client = TestClient(app)
        cls.client.__enter__()
        cls.addClassCleanup(cls.client.__exit__, None, None, None)

    def setUp(self):
        # Tạo Admin cho mỗi test case
        self.admin_email = f"admin_p5_{secrets.token_hex(4)}@example.com"
        reg_admin = self.client.post("/api/v1/auth/register", json={
            "email": self.admin_email,
            "password": "AdminPassword123!",
            "full_name": "Quản Trị Viên Phase 5",
        })
        self.assertEqual(reg_admin.status_code, 201)
        subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", self.admin_email], check=True)

        login_admin = self.client.post("/api/v1/auth/login", json={
            "email": self.admin_email,
            "password": "AdminPassword123!",
        })
        self.assertEqual(login_admin.status_code, 200)
        self.admin_token = login_admin.json()["access_token"]
        self.admin_headers = {"Authorization": f"Bearer {self.admin_token}"}

    def test_01_telemetry_client_error_reporting(self):
        """Kiểm tra báo cáo sự cố 1-click từ Desktop App và Admin duyệt lỗi."""
        # 1. Client gửi báo cáo lỗi kèm log
        payload = {
            "source": "tauri_app",
            "app_version": "1.0.2",
            "os_info": "Windows 11 Pro 64-bit",
            "license_key": "ED25-ABCD-1234-EF99",
            "error_summary": "Lỗi màn hình trắng khi mở trình biên soạn code",
            "log_payload": "[INFO] App started\n[ERROR] Panic in renderer thread",
        }
        res = self.client.post("/api/v1/telemetry/client-error", json=payload)
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data["status"], "recorded")
        self.assertTrue(data["trace_id"].startswith("ERR-"))
        trace_id = data["trace_id"]

        # 2. Admin lấy danh sách báo cáo lỗi
        admin_res = self.client.get("/api/v1/admin/telemetry/reports", headers=self.admin_headers)
        self.assertEqual(admin_res.status_code, 200)
        reports = admin_res.json()
        self.assertTrue(len(reports) >= 1)
        target = next((r for r in reports if r["trace_id"] == trace_id), None)
        self.assertIsNotNone(target)
        self.assertEqual(target["source"], "tauri_app")
        # Kiểm tra License Key đã được che giấu chỉ còn 4 ký tự cuối
        self.assertTrue(target["license_key"].endswith("EF99"))
        self.assertTrue("*" in target["license_key"])

        # 3. Admin cập nhật trạng thái lỗi sang "investigating"
        report_id = target["id"]
        patch_res = self.client.patch(
            f"/api/v1/admin/telemetry/reports/{report_id}",
            json={"status": "investigating"},
            headers=self.admin_headers,
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()["new_status"], "investigating")

    def test_02_telegram_alert_service_and_debounce(self):
        """Kiểm tra Telegram Alert Service: Gửi thành công và cơ chế debounce chống spam."""
        from app.telegram_service import telegram_service

        with patch("httpx.AsyncClient.post") as mock_post:
            mock_res = MagicMock()
            mock_res.status_code = 200
            mock_post.return_value = mock_res

            # Lần 1: Gửi cảnh báo server error -> Gửi thành công
            sent1 = asyncio.run(telegram_service.alert_server_error(
                trace_id="ERR-TEST-001",
                method="POST",
                path="/api/v1/orders/checkout",
                error_msg="Database deadlock detected",
            ))
            self.assertTrue(sent1)
            self.assertEqual(mock_post.call_count, 1)

            # Lần 2: Gửi lại y hệt trong vòng 5 phút -> Bị debounce (suppressed), trả về False
            sent2 = asyncio.run(telegram_service.alert_server_error(
                trace_id="ERR-TEST-001",
                method="POST",
                path="/api/v1/orders/checkout",
                error_msg="Database deadlock detected",
            ))
            self.assertFalse(sent2)
            # mock_post vẫn chỉ được gọi 1 lần (không spam lên Telegram API)
            self.assertEqual(mock_post.call_count, 1)

            # Lần 3: Gửi cảnh báo khác nội dung (Webhook unmatched) -> Gửi thành công
            sent3 = asyncio.run(telegram_service.alert_webhook_unmatched(
                provider="Vietcombank",
                external_tx_ref="FT261128999",
                amount=250000,
                raw_content="CHUYEN TIEN MUA PHAN MEM KHONG CO MA NAP",
            ))
            self.assertTrue(sent3)
            self.assertEqual(mock_post.call_count, 2)

    def test_03_security_headers_present_on_all_responses(self):
        """Kiểm tra Security Headers chuẩn OWASP luôn có trong mọi phản hồi HTTP."""
        res = self.client.get("/api/v1/health")
        self.assertEqual(res.status_code, 200)
        headers = res.headers

        # Trace ID xuyên suốt
        self.assertIn("X-Trace-ID", headers)
        self.assertTrue(len(headers["X-Trace-ID"]) >= 8)

        # Chống MIME-sniffing
        self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")

        # Chống Clickjacking
        self.assertEqual(headers.get("X-Frame-Options"), "DENY")

        # Chính sách Referrer an toàn
        self.assertEqual(headers.get("Referrer-Policy"), "strict-origin-when-cross-origin")

    def test_04_rbac_security_admin_endpoints_forbidden_for_customer(self):
        """Kiểm tra Lớp 2 RBAC: Khách hàng thường không thể truy cập bất kỳ endpoint Quản trị viên nào."""
        # Tạo tài khoản khách thông thường
        cust_email = f"customer_sec_{secrets.token_hex(4)}@example.com"
        reg = self.client.post("/api/v1/auth/register", json={
            "email": cust_email, "password": "Password123@", "full_name": "Khách Thường"
        })
        self.assertEqual(reg.status_code, 201)

        login_res = self.client.post("/api/v1/auth/login", json={"email": cust_email, "password": "Password123@"})
        cust_token = login_res.json()["access_token"]
        cust_headers = {"Authorization": f"Bearer {cust_token}"}

        # Thử truy cập hàng loạt API Admin
        endpoints_to_test = [
            ("GET", "/api/v1/admin/products"),
            ("POST", "/api/v1/admin/products"),
            ("GET", "/api/v1/admin/orders"),
            ("GET", "/api/v1/admin/webhooks"),
            ("GET", "/api/v1/admin/telemetry/reports"),
        ]

        for method, endpoint in endpoints_to_test:
            if method == "GET":
                r = self.client.get(endpoint, headers=cust_headers)
            else:
                r = self.client.post(endpoint, json={}, headers=cust_headers)
            self.assertEqual(r.status_code, 403, f"Endpoint {endpoint} phải trả về 403 Forbidden cho khách thường!")

    def test_05_backup_script_execution(self):
        """Kiểm tra logic nén và dọn dẹp của kịch bản sao lưu PostgreSQL."""
        root = Path(__file__).resolve().parents[2]
        if str(root) not in sys.path:
            sys.path.insert(0, str(root))
        from scripts import backup_postgres_r2 as backup
        from cryptography.fernet import Fernet

        # Kiểm tra nén bằng pg_dump giả lập, không kết nối database thật.
        def dump_result(command, **kwargs):
            Path(command[command.index("-f") + 1]).write_text("-- regression database dump\nSELECT 1;", encoding="utf-8")

        with tempfile.TemporaryDirectory() as folder, \
             patch.dict(os.environ, {"BACKUP_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii")}), \
             patch.object(backup, "BACKUP_DIR", Path(folder)), \
             patch.object(backup.shutil, "which", return_value="pg_dump"), \
             patch.object(backup.subprocess, "run", side_effect=dump_result):
            backup_file = backup.create_backup()
            self.assertTrue(backup_file.name.endswith(".sql.gz.fernet"))
            self.assertIn(b"SELECT 1;", backup.decrypt_backup(backup_file))
            self.assertNotIn(b"SELECT 1;", backup_file.read_bytes())
            backup.cleanup_old_backups()
            self.assertTrue(backup_file.exists())

        with patch.object(backup.shutil, "which", return_value=None):
            with self.assertRaises(RuntimeError):
                backup.create_backup()


if __name__ == "__main__":
    unittest.main()
