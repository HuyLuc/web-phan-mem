from installer_fixture import add_installer
import os
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


class Phase3OrdersAndRefundsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(temp.cleanup)
        from loguru import logger
        cls.addClassCleanup(logger.remove)

        cls.webhook_secret = secrets.token_hex(16)
        db_url = f"sqlite+aiosqlite:///{Path(temp.name).as_posix()}/phase3_test.db"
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
        # 1. Đăng ký Admin và nâng quyền qua CLI
        self.admin_email = f"admin_{secrets.token_hex(4)}@example.com"
        reg_admin = self.client.post("/api/v1/auth/register", json={
            "email": self.admin_email,
            "password": "AdminPassword123!",
            "full_name": "Quản Trị Viên",
        })
        self.assertEqual(reg_admin.status_code, 201)

        # Cấp quyền admin qua app.cli promote-admin
        subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", self.admin_email], check=True)

        # Đăng nhập lại để nhận token quyền admin
        login_admin = self.client.post("/api/v1/auth/login", json={
            "email": self.admin_email,
            "password": "AdminPassword123!",
        })
        self.assertEqual(login_admin.status_code, 200)
        self.admin_token = login_admin.json()["access_token"]

        # 2. Đăng ký Customer
        self.user_email = f"cust_{secrets.token_hex(4)}@example.com"
        reg_user = self.client.post("/api/v1/auth/register", json={
            "email": self.user_email,
            "password": "UserPassword123!",
            "full_name": "Khách Hàng Phase 3",
        })
        self.assertEqual(reg_user.status_code, 201)
        self.user_token = reg_user.json()["access_token"]

        # 3. Tạo Product và 2 gói giá (1 Tháng: 50.000đ, 1 Năm: 500.000đ)
        prod_res = self.client.post(
            "/api/v1/admin/products",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "slug": f"app-pro-{secrets.token_hex(3)}",
                "name": "Visual Studio Pro Tool",
                "short_description": "Công cụ lập trình cao cấp",
                "content_md": "# Chi tiết công cụ",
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
                "code": "plan-month",
                "name": "Gói 1 Tháng",
                "price_vnd": 50000,
                "duration_days": 30,
                "max_devices": 2,
                "is_active": True,
            },
        )
        self.assertEqual(plan_res.status_code, 201)
        self.plan_month_id = plan_res.json()["id"]

        plan_year_res = self.client.post(
            f"/api/v1/admin/products/{self.product_id}/plans",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "code": "plan-year",
                "name": "Gói 1 Năm",
                "price_vnd": 500000,
                "duration_days": 365,
                "max_devices": 5,
                "is_active": True,
            },
        )
        self.assertEqual(plan_year_res.status_code, 201)
        self.plan_year_id = plan_year_res.json()["id"]

    def _credit_wallet(self, amount_vnd: int):
        """Hàm trợ giúp nạp tiền trực tiếp vào ví qua webhook."""
        # Tạo deposit order
        dep = self.client.post(
            "/api/v1/wallet/deposits",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"amount_vnd": amount_vnd},
        )
        self.assertEqual(dep.status_code, 201)
        code = dep.json()["deposit_code"]

        # Gọi webhook ngân hàng để cộng ví
        wh_res = self.client.post(
            "/api/v1/webhooks/bank",
            headers={"Authorization": f"Bearer {self.webhook_secret}"},
            json={
                "id": f"TX_{secrets.token_hex(6)}",
                "amount": amount_vnd,
                "content": f"Chuyen khoan {code}",
            },
        )
        self.assertEqual(wh_res.status_code, 200)

    def test_01_checkout_insufficient_balance(self):
        """Kiểm tra khi ví = 0đ thanh toán gói 50.000đ -> trả về HTTP 402 INSUFFICIENT_BALANCE."""
        res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"plan_id": self.plan_month_id, "order_type": "NEW"},
        )
        self.assertEqual(res.status_code, 402)
        detail = res.json()["detail"]
        self.assertEqual(detail["error_code"], "INSUFFICIENT_BALANCE")
        self.assertEqual(detail["needed_amount_vnd"], 50000)
        self.assertEqual(detail["current_balance_vnd"], 0)

    def test_02_checkout_new_order_success(self):
        """Nạp 100.000đ -> Mua gói 50.000đ -> Ví còn 50.000đ, sinh License Key ED25519, đơn COMPLETED."""
        self._credit_wallet(100000)

        # Mua gói
        res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"plan_id": self.plan_month_id, "order_type": "NEW"},
        )
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data["status"], "COMPLETED")
        self.assertEqual(data["amount_vnd"], 50000)
        self.assertTrue(data["license_key"].startswith("ED25519-"))

        # Kiểm tra ví còn 50.000đ
        wallet_res = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {self.user_token}"})
        self.assertEqual(wallet_res.status_code, 200)
        self.assertEqual(wallet_res.json()["balance_vnd"], 50000)

    def test_03_checkout_renewal_order_success(self):
        """Mua mới rồi gia hạn -> Hạn sử dụng của License Key được cộng dồn thời gian."""
        self._credit_wallet(200000)

        # 1. Mua mới
        res1 = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"plan_id": self.plan_month_id, "order_type": "NEW"},
        )
        self.assertEqual(res1.status_code, 201)
        lic_key = res1.json()["license_key"]

        # Lấy license ID
        lics_res = self.client.get("/api/v1/licenses/my-licenses", headers={"Authorization": f"Bearer {self.user_token}"})
        self.assertEqual(lics_res.status_code, 200)
        target_lic = next(l for l in lics_res.json() if l["license_key"] == lic_key)
        expire_before = target_lic["expires_at"]

        # 2. Gia hạn thêm 1 tháng
        res2 = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={
                "plan_id": self.plan_month_id,
                "order_type": "RENEWAL",
                "target_license_id": target_lic["id"],
            },
        )
        self.assertEqual(res2.status_code, 201)
        self.assertEqual(res2.json()["order_type"], "RENEWAL")

        # Kiểm tra hạn sử dụng mới đã được cộng thêm
        lics_res2 = self.client.get("/api/v1/licenses/my-licenses", headers={"Authorization": f"Bearer {self.user_token}"})
        updated_lic = next(l for l in lics_res2.json() if l["id"] == target_lic["id"])
        self.assertGreater(updated_lic["expires_at"], expire_before)

    def test_04_admin_refund_to_wallet(self):
        """Admin hoàn tiền về ví: tiền cộng lại ví khách, đơn thành REFUNDED, license bị REVOKED."""
        self._credit_wallet(100000)

        # Mua gói 50.000đ
        res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"plan_id": self.plan_month_id, "order_type": "NEW"},
        )
        self.assertEqual(res.status_code, 201)
        order_id = res.json()["id"]
        lic_key = res.json()["license_key"]

        # Ví hiện tại còn 50.000đ
        wallet_before = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {self.user_token}"}).json()["balance_vnd"]
        self.assertEqual(wallet_before, 50000)

        # Admin hoàn tiền về ví
        refund_res = self.client.post(
            f"/api/v1/admin/orders/{order_id}/refund",
            headers={"Authorization": f"Bearer {self.admin_token}"},
            json={
                "refund_method": "WALLET",
                "refund_reason": "Không tương thích phiên bản hệ điều hành",
                "admin_note": "Hoàn tiền cho khách qua ví",
            },
        )
        self.assertEqual(refund_res.status_code, 200)
        self.assertEqual(refund_res.json()["status"], "REFUNDED")

        # Ví được hoàn lại 50.000đ -> trở về 100.000đ
        wallet_after = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {self.user_token}"}).json()["balance_vnd"]
        self.assertEqual(wallet_after, 100000)

        # License bị REVOKED
        lics_res = self.client.get("/api/v1/licenses/my-licenses", headers={"Authorization": f"Bearer {self.user_token}"})
        lic = next(l for l in lics_res.json() if l["license_key"] == lic_key)
        self.assertEqual(lic["status"], "revoked")

    def test_05_admin_export_csv_and_revenue(self):
        """Kiểm tra xuất báo cáo CSV và thống kê doanh thu."""
        self._credit_wallet(100000)
        self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {self.user_token}"},
            json={"plan_id": self.plan_month_id, "order_type": "NEW"},
        )

        # 1. Export CSV
        csv_res = self.client.get(
            "/api/v1/admin/reports/orders/export-csv",
            headers={"Authorization": f"Bearer {self.admin_token}"},
        )
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("text/csv", csv_res.headers["content-type"])
        text = csv_res.content.decode("utf-8-sig")
        self.assertIn("Mã đơn hàng", text)
        self.assertIn("Email khách hàng", text)

        # 2. Revenue Report
        rev_res = self.client.get(
            "/api/v1/admin/reports/revenue",
            headers={"Authorization": f"Bearer {self.admin_token}"},
        )
        self.assertEqual(rev_res.status_code, 200)
        data = rev_res.json()
        self.assertIn("completed_revenue_vnd", data)
        self.assertIn("net_revenue_vnd", data)
        self.assertGreaterEqual(data["total_orders"], 1)

    def test_06_cron_check_expiring_licenses(self):
        """Kiểm tra endpoint cronjob quét các license sắp hết hạn."""
        cron_res = self.client.post(
            "/api/v1/admin/cron/check-expiring-licenses",
            headers={"Authorization": f"Bearer {self.admin_token}"},
        )
        self.assertEqual(cron_res.status_code, 200)
        self.assertTrue(cron_res.json()["ok"])


if __name__ == "__main__":
    unittest.main()
