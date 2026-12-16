from installer_fixture import add_installer
import os
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


class Phase4LicenseServerAndR2Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(temp.cleanup)
        from loguru import logger
        cls.addClassCleanup(logger.remove)

        cls.webhook_secret = secrets.token_hex(16)
        db_url = f"sqlite+aiosqlite:///{Path(temp.name).as_posix()}/phase4_test.db"
        env = patch.dict(os.environ, {
            "APP_ENV": "development",
            "DATABASE_URL": db_url,
            "LOG_DIR": temp.name,
            "JWT_SECRET_KEY": secrets.token_hex(32),
            "TURNSTILE_SECRET_KEY": "",
            "BANK_WEBHOOK_SECRET": cls.webhook_secret,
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
        # 1. Tạo Admin
        self.admin_email = f"admin_p4_{secrets.token_hex(4)}@example.com"
        reg_admin = self.client.post("/api/v1/auth/register", json={
            "email": self.admin_email,
            "password": "AdminPassword123!",
            "full_name": "Quản Trị Viên Phase 4",
        })
        self.assertEqual(reg_admin.status_code, 201)
        subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", self.admin_email], check=True)

        login_admin = self.client.post("/api/v1/auth/login", json={
            "email": self.admin_email,
            "password": "AdminPassword123!",
        })
        self.assertEqual(login_admin.status_code, 200)
        self.admin_token = login_admin.json()["access_token"]

        # 2. Tạo Customer
        self.user_email = f"cust_p4_{secrets.token_hex(4)}@example.com"
        reg_user = self.client.post("/api/v1/auth/register", json={
            "email": self.user_email,
            "password": "UserPassword123!",
            "full_name": "Khách Hàng Phase 4",
        })
        self.assertEqual(reg_user.status_code, 201)
        self.user_token = reg_user.json()["access_token"]

        # 3. Tạo Product & Plan (cho phép tối đa 2 thiết bị)
        self.slug = f"photo-editor-{secrets.token_hex(3)}"
        prod_res = self.client.post(
            "/api/v1/admin/products",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "slug": self.slug,
                "name": "Tauri Photo Editor Pro",
                "short_description": "Chỉnh sửa ảnh chuyên nghiệp",
                "content_md": "# Chi tiết",
                "is_free": False,
                "status": "published",
            },
        )
        self.assertEqual(prod_res.status_code, 201)
        self.product_id = prod_res.json()["id"]
        add_installer(self.product_id)

        plan_res = self.client.post(
            f"/api/v1/admin/products/{self.product_id}/plans",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "code": "pro-yearly",
                "name": "Bản quyền 1 Năm",
                "price_vnd": 100000,
                "duration_days": 365,
                "max_devices": 2,
                "is_active": True,
            },
        )
        self.assertEqual(plan_res.status_code, 201)
        self.plan_id = plan_res.json()["id"]

        # 4. Nạp tiền ví khách và mua bản quyền để lấy License Key thật
        dep = self.client.post(
            "/api/v1/wallet/deposits",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"amount_vnd": 200000},
        )
        self.assertEqual(dep.status_code, 201)
        code = dep.json()["deposit_code"]

        wh = self.client.post(
            "/api/v1/webhooks/bank",
            headers={"Authorization": f"Bearer {self.webhook_secret}"},
            json={"id": f"TX_{secrets.token_hex(6)}", "amount": 200000, "content": f"Nap {code}"},
        )
        self.assertEqual(wh.status_code, 200)

        checkout_res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"plan_id": self.plan_id, "order_type": "NEW"},
        )
        self.assertEqual(checkout_res.status_code, 201)
        self.license_key = checkout_res.json()["license_key"]

        # Lấy license ID
        lics = self.client.get("/api/v1/licenses/my-licenses", headers={"Authorization": f"Bearer {self.user_token}"}).json()
        self.license_id = next(l["id"] for l in lics if l["license_key"] == self.license_key)

    def test_01_license_crypto_signing_and_verification(self):
        """Kiểm tra chữ ký số Ed25519: Ký và xác minh token hợp lệ, phát hiện token giả mạo."""
        from app.license_crypto import sign_license_payload, verify_license_payload

        payload = {
            "license_key": self.license_key,
            "hwid": "hwid-test-macbook-pro",
            "expires_at": 1899999999,
        }
        token = sign_license_payload(payload)
        self.assertIn(".", token)

        # Xác minh chữ ký đúng
        verified = verify_license_payload(token)
        self.assertIsNotNone(verified)
        self.assertEqual(verified["license_key"], self.license_key)
        self.assertEqual(verified["hwid"], "hwid-test-macbook-pro")

        # Giả mạo nội dung token -> verify phải thất bại
        tampered_token = token[:-4] + "ABCD"
        self.assertIsNone(verify_license_payload(tampered_token))

    def test_02_activate_and_validate_heartbeat(self):
        """Kích hoạt thiết bị 1 (Tauri Desktop App) và gọi Heartbeat gia hạn Offline Grace."""
        from app.license_crypto import verify_license_payload

        hwid_1 = "hwid-apple-m2-macbook-pro"
        act_res = self.client.post(
            "/api/v1/licenses/activate",
            json={
                "license_key": self.license_key,
                "hwid": hwid_1,
                "device_name": "MacBook Pro M2 Max",
                "app_version": "1.0.0",
            },
        )
        self.assertEqual(act_res.status_code, 200)
        data = act_res.json()
        self.assertEqual(data["status"], "active")
        self.assertIn("signed_token", data)
        self.assertEqual(data["offline_grace_days"], 7)

        # Client Tauri xác thực token bằng Public Key
        verified = verify_license_payload(data["signed_token"])
        self.assertIsNotNone(verified)
        self.assertEqual(verified["hwid"], hwid_1)
        self.assertIn("offline_grace_until", verified)

        # Heartbeat định kỳ
        val_res = self.client.post(
            "/api/v1/licenses/validate",
            json={
                "license_key": self.license_key,
                "hwid": hwid_1,
                "app_version": "1.0.1",
            },
        )
        self.assertEqual(val_res.status_code, 200)
        val_data = val_res.json()
        self.assertEqual(val_data["status"], "active")
        self.assertIn("signed_token", val_data)

    def test_03_max_devices_limit_and_revoke_from_web(self):
        """
        Kiểm tra hạn mức thiết bị:
        - Máy 1 kích hoạt OK
        - Máy 2 kích hoạt OK (đủ 2 máy)
        - Máy 3 kích hoạt -> Bị chặn 409 MAX_DEVICES_REACHED
        - Khách vào Web gỡ Máy 1 -> Máy 3 kích hoạt thành công!
        """
        hwid_1 = "hwid-device-1-office"
        hwid_2 = "hwid-device-2-laptop"
        hwid_3 = "hwid-device-3-home"

        # Kích hoạt máy 1 và máy 2
        res1 = self.client.post("/api/v1/licenses/activate", json={"license_key": self.license_key, "hwid": hwid_1, "device_name": "PC Cty"})
        self.assertEqual(res1.status_code, 200)

        res2 = self.client.post("/api/v1/licenses/activate", json={"license_key": self.license_key, "hwid": hwid_2, "device_name": "Laptop Dell"})
        self.assertEqual(res2.status_code, 200)

        # Kích hoạt máy 3 vượt quá 2 máy -> 409 Conflict
        res3 = self.client.post("/api/v1/licenses/activate", json={"license_key": self.license_key, "hwid": hwid_3, "device_name": "PC Nhà"})
        self.assertEqual(res3.status_code, 409)
        self.assertEqual(res3.json()["detail"]["error_code"], "MAX_DEVICES_REACHED")

        # Khách truy cập Customer Portal xem danh sách thiết bị
        devices_res = self.client.get(
            f"/api/v1/licenses/{self.license_id}/devices",
            headers={"Authorization": f"Bearer {self.user_token}"},
        )
        self.assertEqual(devices_res.status_code, 200)
        dev_list = devices_res.json()
        self.assertEqual(len(dev_list), 2)

        # Gỡ máy 1 từ Web
        dev1 = next(d for d in dev_list if d["device_name"] == "PC Cty")
        del_res = self.client.delete(
            f"/api/v1/licenses/{self.license_id}/devices/{dev1['id']}",
            headers={"Authorization": f"Bearer {self.user_token}"},
        )
        self.assertEqual(del_res.status_code, 200)

        # Máy 1 gọi heartbeat -> Bị từ chối 403 DEVICE_REVOKED
        val1 = self.client.post("/api/v1/licenses/validate", json={"license_key": self.license_key, "hwid": hwid_1})
        self.assertEqual(val1.status_code, 403)
        self.assertEqual(val1.json()["detail"]["error_code"], "DEVICE_REVOKED")

        # Máy 3 kích hoạt lại -> Thành công vì slot đã được giải phóng
        res3_retry = self.client.post("/api/v1/licenses/activate", json={"license_key": self.license_key, "hwid": hwid_3, "device_name": "PC Nhà"})
        self.assertEqual(res3_retry.status_code, 200)

    def test_04_deactivate_directly_from_client(self):
        """Kiểm tra tính năng 'Gỡ kích hoạt máy này' trực tiếp trên Tauri Desktop App."""
        hwid = "hwid-direct-deact"
        self.client.post("/api/v1/licenses/activate", json={"license_key": self.license_key, "hwid": hwid})

        # Gỡ trực tiếp từ client
        deact_res = self.client.post(
            "/api/v1/licenses/deactivate",
            json={"license_key": self.license_key, "hwid": hwid},
        )
        self.assertEqual(deact_res.status_code, 200)
        self.assertTrue(deact_res.json()["ok"])

    def test_05_r2_releases_and_tauri_auto_update(self):
        """
        Kiểm tra Cloudflare R2 Presigned URLs và chuẩn Auto-Update của Tauri:
        - Admin tạo Release 1.0.0 và 1.1.0 kèm Asset Updater
        - Client đang ở 1.0.0 kiểm tra cập nhật -> Nhận bản 1.1.0 (HTTP 200)
        - Client đang ở 1.1.0 kiểm tra cập nhật -> HTTP 204 No Content
        """
        # 1. Admin tạo Release 1.0.0
        rel1 = self.client.post(
            f"/api/v1/admin/products/{self.product_id}/releases",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={"version": "1.0.0", "changelog_md": "- Khởi tạo phiên bản đầu tiên", "is_published": True},
        ).json()

        # Thêm file installer cho 1.0.0
        self.client.post(
            f"/api/v1/admin/releases/{rel1['id']}/assets",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "platform": "windows-x86_64",
                "file_type": "installer",
                "file_size_bytes": 45000000,
                "sha256_hash": "a" * 64,
                "r2_object_key": f"releases/{self.slug}/1.0.0/windows-x86_64/setup.exe",
            },
        )

        # 2. Khách hàng đã có bản quyền lấy link tải bộ cài
        dl_res = self.client.get(
            f"/api/v1/products/{self.slug}/downloads/windows-x86_64",
            headers={"Authorization": f"Bearer {self.user_token}"},
        )
        self.assertEqual(dl_res.status_code, 200)
        self.assertIn("download_url", dl_res.json())

        # 3. Admin tạo Release 1.1.0 có gói update cho Tauri
        rel2 = self.client.post(
            f"/api/v1/admin/products/{self.product_id}/releases",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={"version": "1.1.0", "changelog_md": "- Cải thiện hiệu năng xử lý ảnh\n- Sửa lỗi crash", "is_published": True},
        ).json()

        self.client.post(
            f"/api/v1/admin/releases/{rel2['id']}/assets",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "platform": "windows-x86_64",
                "file_type": "updater_bundle",
                "file_size_bytes": 12000000,
                "sha256_hash": "b" * 64,
                "r2_object_key": f"releases/{self.slug}/1.1.0/windows-x86_64/update.nsis.zip",
                "tauri_signature": "signature_ed25519_sample_base64",
            },
        )

        # 4. Client ở bản 1.0.0 kiểm tra cập nhật
        update_check = self.client.get(f"/api/v1/releases/{self.slug}/windows-x86_64/1.0.0")
        self.assertEqual(update_check.status_code, 200)
        up_data = update_check.json()
        self.assertEqual(up_data["version"], "1.1.0")
        self.assertIn("update.nsis.zip", up_data["url"])
        self.assertEqual(up_data["signature"], "signature_ed25519_sample_base64")

        # 5. Client ở bản 1.1.0 kiểm tra cập nhật -> 204 No Content
        no_update = self.client.get(f"/api/v1/releases/{self.slug}/windows-x86_64/1.1.0")
        self.assertEqual(no_update.status_code, 204)


if __name__ == "__main__":
    unittest.main()
