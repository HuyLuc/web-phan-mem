"""Kiểm thử tính năng Phase 6: Mã giảm giá (Coupons) và Nâng cấp gói bù trừ (Plan Upgrade)."""

from installer_fixture import add_installer
import os
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi.testclient import TestClient

from app.auth import dummy_hash, hasher
from app.config import get_settings
from app.db import configure_db
from app.enums import DiscountType, LicenseStatus, OrderType, Role
from app.main import app
from app.models import Base, Coupon, License, Order, Product, ProductPlan, User, Wallet


class Phase6CouponsAndUpgradesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.db_path = os.path.join(cls.temp_dir.name, "test_phase6.db").replace("\\", "/")
        cls.db_url = f"sqlite+aiosqlite:///{cls.db_path}"

        os.environ["DATABASE_URL"] = cls.db_url
        os.environ["APP_ENV"] = "development"
        os.environ["JWT_SECRET_KEY"] = "super-secret-key-phase6-test-only-1234567890"
        os.environ["TURNSTILE_SECRET_KEY"] = ""

        from app.config import get_settings
        get_settings.cache_clear()

        backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
        subprocess.run(
            ["alembic", "upgrade", "head"],
            cwd=backend_dir,
            env=os.environ,
            check=True,
            capture_output=True,
        )

        configure_db(cls.db_url)
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        import asyncio
        from app.db import engine
        try:
            asyncio.run(engine.dispose())
        except Exception:
            pass
        try:
            cls.temp_dir.cleanup()
        except Exception:
            pass

    def _create_user(self, email: str, role: Role = Role.CUSTOMER, balance: int = 500000):
        res = self.client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "SecurePassword123@", "full_name": "Test User"},
        )
        self.assertEqual(res.status_code, 201)
        token = res.json()["access_token"]

        if role == Role.ADMIN:
            backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
            subprocess.run(
                ["python", "-m", "app.cli", "promote-admin", email],
                cwd=backend_dir,
                env=os.environ,
                check=True,
                capture_output=True,
            )

        if balance > 0:
            dep_res = self.client.post(
                "/api/v1/wallet/deposits",
                headers={"Authorization": f"Bearer {token}"},
                json={"amount_vnd": balance},
            )
            deposit_code = dep_res.json()["deposit_code"]
            self.client.post(
                "/api/v1/webhooks/bank",
                json={
                    "gateway": "vietqr",
                    "transactionDate": datetime.now(timezone.utc).isoformat(),
                    "accountNumber": "0987654321",
                    "code": None,
                    "content": f"Chuyen khoan {deposit_code}",
                    "transferType": "in",
                    "transferAmount": balance,
                    "accumulated": 1000000,
                    "subAccount": None,
                    "referenceCode": f"REF-{uuid4().hex[:8]}",
                    "description": "Nap tien test",
                },
            )

        return token, email

    def _setup_product_and_plans(self, admin_token: str):
        slug = f"app-{uuid4().hex[:6]}"
        prod_res = self.client.post(
            "/api/v1/admin/products",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "slug": slug,
                "name": "Super Tool Pro",
                "short_description": "Công cụ mạnh mẽ",
                "content_md": "Mô tả chi tiết",
                "is_free": False,
                "status": "published",
            },
        )
        self.assertEqual(prod_res.status_code, 201)
        product_id = prod_res.json()["id"]
        add_installer(product_id)

        # Gói Tháng: 100.000đ (30 ngày)
        p1 = self.client.post(
            f"/api/v1/admin/products/{product_id}/plans",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "code": "monthly",
                "name": "Gói 1 Tháng",
                "price_vnd": 100000,
                "duration_days": 30,
                "max_devices": 1,
                "is_active": True,
            },
        ).json()

        # Gói Năm: 800.000đ (365 ngày)
        p2 = self.client.post(
            f"/api/v1/admin/products/{product_id}/plans",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "code": "yearly",
                "name": "Gói 1 Năm",
                "price_vnd": 800000,
                "duration_days": 365,
                "max_devices": 3,
                "is_active": True,
            },
        ).json()

        return product_id, p1["id"], p2["id"]

    def test_01_admin_crud_coupons(self):
        """Admin tạo, xem, cập nhật và xóa mã giảm giá."""
        admin_token, _ = self._create_user(f"admin_p6_{uuid4().hex[:6]}@example.com", Role.ADMIN, balance=0)
        cust_token, _ = self._create_user(f"cust_p6_{uuid4().hex[:6]}@example.com", Role.CUSTOMER, balance=0)

        # 1. Customer tạo coupon -> bị chặn 403 Forbidden
        res = self.client.post(
            "/api/v1/admin/coupons",
            headers={"Authorization": f"Bearer {cust_token}"},
            json={
                "code": "HACK",
                "discount_type": "PERCENT",
                "discount_value": 50,
            },
        )
        self.assertEqual(res.status_code, 403)

        # 2. Admin tạo mã giảm 20%
        code = f"SALE20_{uuid4().hex[:4].upper()}"
        res = self.client.post(
            "/api/v1/admin/coupons",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "code": code,
                "discount_type": "PERCENT",
                "discount_value": 20,
                "max_discount_vnd": 50000,
                "min_order_amount_vnd": 50000,
                "max_uses": 10,
            },
        )
        self.assertEqual(res.status_code, 201)
        coupon_id = res.json()["id"]
        self.assertEqual(res.json()["code"], code)
        self.assertEqual(res.json()["discount_value"], 20)

        # 3. Admin lấy danh sách coupons
        list_res = self.client.get(
            "/api/v1/admin/coupons",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(list_res.status_code, 200)
        codes = [c["code"] for c in list_res.json()]
        self.assertIn(code, codes)

        # 4. Admin cập nhật trạng thái tạm khóa mã
        patch_res = self.client.patch(
            f"/api/v1/admin/coupons/{coupon_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_active": False},
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertFalse(patch_res.json()["is_active"])

    def test_02_validate_coupon_customer(self):
        """Khách hàng kiểm tra tính hợp lệ của mã giảm giá."""
        admin_token, _ = self._create_user(f"admin_p6_2_{uuid4().hex[:6]}@example.com", Role.ADMIN, balance=0)
        prod_id, p1_id, _ = self._setup_product_and_plans(admin_token)

        code = f"GIAM50K_{uuid4().hex[:4].upper()}"
        self.client.post(
            "/api/v1/admin/coupons",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "code": code,
                "discount_type": "FIXED_VND",
                "discount_value": 50000,
                "min_order_amount_vnd": 60000,
                "max_uses": 5,
            },
        )

        # 1. Validate mã hợp lệ
        res = self.client.post(
            "/api/v1/orders/validate-coupon",
            json={"code": code, "plan_id": p1_id},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["is_valid"])
        self.assertEqual(data["discount_amount_vnd"], 50000)
        self.assertEqual(data["original_price_vnd"], 100000)
        self.assertEqual(data["final_price_vnd"], 50000)

        # 2. Validate mã không tồn tại
        res = self.client.post(
            "/api/v1/orders/validate-coupon",
            json={"code": "KHONG_TON_TAI", "plan_id": p1_id},
        )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.json()["is_valid"])

    def test_03_checkout_with_coupon_percent(self):
        """Khách mua phần mềm áp dụng mã giảm giá 20%: trừ ví đúng số tiền sau giảm."""
        admin_token, _ = self._create_user(f"admin_p6_3_{uuid4().hex[:6]}@example.com", Role.ADMIN, balance=0)
        prod_id, p1_id, _ = self._setup_product_and_plans(admin_token)

        code = f"DISC20_{uuid4().hex[:4].upper()}"
        self.client.post(
            "/api/v1/admin/coupons",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "code": code,
                "discount_type": "PERCENT",
                "discount_value": 20,
                "max_discount_vnd": 30000,
            },
        )

        cust_token, _ = self._create_user(f"cust_p6_3_{uuid4().hex[:6]}@example.com", Role.CUSTOMER, balance=100000)

        # Mua gói 100.000đ áp dụng mã giảm 20% (giảm 20.000đ) -> Thanh toán 80.000đ
        checkout_res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {cust_token}"},
            json={
                "plan_id": p1_id,
                "order_type": "NEW",
                "coupon_code": code,
            },
        )
        self.assertEqual(checkout_res.status_code, 201)
        data = checkout_res.json()
        self.assertEqual(data["amount_vnd"], 80000)
        self.assertEqual(data["discount_amount_vnd"], 20000)
        self.assertEqual(data["original_amount_vnd"], 100000)

        # Kiểm tra số dư ví còn lại 20.000đ
        wallet_res = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {cust_token}"})
        self.assertEqual(wallet_res.status_code, 200)
        self.assertEqual(wallet_res.json()["balance_vnd"], 20000)

    def test_04_plan_upgrade_with_credit(self):
        """Khách nâng cấp từ gói Tháng lên gói Năm: được tự động bù trừ giá gói cũ."""
        admin_token, _ = self._create_user(f"admin_p6_4_{uuid4().hex[:6]}@example.com", Role.ADMIN, balance=0)
        prod_id, p1_id, p2_id = self._setup_product_and_plans(admin_token)

        cust_token, _ = self._create_user(f"cust_p6_4_{uuid4().hex[:6]}@example.com", Role.CUSTOMER, balance=1000000)

        # 1. Khách mua gói Tháng (100.000đ)
        init_order = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {cust_token}"},
            json={"plan_id": p1_id, "order_type": "NEW"},
        ).json()

        # Lấy License ID vừa mua
        lic_res = self.client.get("/api/v1/licenses/my-licenses", headers={"Authorization": f"Bearer {cust_token}"})
        license_id = lic_res.json()[0]["id"]

        # 2. Xem các lựa chọn nâng cấp khả dụng
        opts_res = self.client.get(
            f"/api/v1/licenses/{license_id}/upgrade-options",
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        self.assertEqual(opts_res.status_code, 200)
        options = opts_res.json()
        self.assertGreaterEqual(len(options), 1)

        opt_yearly = [o for o in options if o["target_plan_id"] == p2_id][0]
        # Vì vừa mua xong còn nguyên ~30 ngày nên khấu trừ ~100.000đ
        self.assertGreaterEqual(opt_yearly["credit_vnd"], 95000)
        # Số tiền cần thanh toán cho gói Năm (800.000đ) giảm xuống còn ~700.000đ
        self.assertLessEqual(opt_yearly["amount_to_pay_vnd"], 705000)

        # 3. Tiến hành nâng cấp gói
        upgrade_res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {cust_token}"},
            json={
                "plan_id": p2_id,
                "order_type": "UPGRADE",
                "target_license_id": license_id,
            },
        )
        self.assertEqual(upgrade_res.status_code, 201)
        up_data = upgrade_res.json()
        self.assertEqual(up_data["order_type"], "UPGRADE")

        # 4. Kiểm tra License đã được nâng cấp lên gói Năm
        lic_after = self.client.get("/api/v1/licenses/my-licenses", headers={"Authorization": f"Bearer {cust_token}"}).json()[0]
        self.assertEqual(lic_after["plan_name"], "Gói 1 Năm")
        self.assertEqual(lic_after["max_devices"], 3)


if __name__ == "__main__":
    unittest.main()
