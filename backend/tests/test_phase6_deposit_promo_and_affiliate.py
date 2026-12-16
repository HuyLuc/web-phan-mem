from installer_fixture import add_installer
import os
import secrets
import subprocess
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.db import configure_db
from app.enums import Role
from app.main import app


class Phase6DepositPromoAndAffiliateTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.db_path = os.path.join(cls.temp_dir.name, "test_promo_aff.db").replace("\\", "/")
        cls.db_url = f"sqlite+aiosqlite:///{cls.db_path}"

        os.environ["DATABASE_URL"] = cls.db_url
        os.environ["APP_ENV"] = "development"
        os.environ["JWT_SECRET_KEY"] = "super-secret-key-phase6-promo-affiliate-12345"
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

    def _create_user(self, email: str, role: Role = Role.CUSTOMER, balance: int = 0, referral_code: str | None = None) -> tuple[str, str]:
        payload = {
            "email": email,
            "password": "Password123@",
            "full_name": "Test User",
            "challenge": "dummy",
        }
        if referral_code:
            payload["referral_code"] = referral_code

        res = self.client.post("/api/v1/auth/register", json=payload)
        self.assertEqual(res.status_code, 201)
        token = res.json()["access_token"]

        import asyncio
        import sqlite3
        conn = sqlite3.connect(self.db_path)
        cur = conn.cursor()
        cur.execute("SELECT id FROM users WHERE email = ?", (email,))
        row = cur.fetchone()
        user_id = row[0]
        if role == Role.ADMIN:
            cur.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user_id,))
        if balance > 0:
            cur.execute("UPDATE wallets SET balance_vnd = ? WHERE user_id = ?", (balance, user_id))
        conn.commit()
        conn.close()

        res_login = self.client.post("/api/v1/auth/login", json={"email": email, "password": "Password123@"})
        self.assertEqual(res_login.status_code, 200)
        return res_login.json()["access_token"], user_id

    def _setup_product_and_plan(self, admin_token: str, price_vnd: int = 100000) -> tuple[str, str]:
        p_res = self.client.post(
            "/api/v1/admin/products",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "slug": f"app-test-{uuid4().hex[:6]}",
                "name": "Affiliate App Test",
                "short_description": "Testing affiliate system",
                "content_md": "Description",
                "is_free": False,
                "status": "published",
            },
        )
        self.assertEqual(p_res.status_code, 201)
        product_id = p_res.json()["id"]
        add_installer(product_id)

        pl_res = self.client.post(
            f"/api/v1/admin/products/{product_id}/plans",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "code": "plan-1m",
                "name": "Gói 1 Tháng",
                "price_vnd": price_vnd,
                "duration_days": 30,
                "max_devices": 2,
                "is_active": True,
            },
        )
        self.assertEqual(pl_res.status_code, 201)
        plan_id = pl_res.json()["id"]
        return product_id, plan_id

    def test_01_deposit_promotion_auto_bonus(self):
        """Khách nạp đạt mốc khuyến mãi: được tự động cộng tiền thưởng % vào ví."""
        admin_token, _ = self._create_user(f"admin_p6_promo_{uuid4().hex[:6]}@example.com", Role.ADMIN)
        cust_token, cust_id = self._create_user(f"cust_p6_promo_{uuid4().hex[:6]}@example.com", Role.CUSTOMER)

        # 1. Admin cấu hình: Bật khuyến mãi nạp ví tặng 10% cho mốc từ 200.000đ
        self.client.put(
            "/api/v1/admin/settings/deposit_promo_enabled",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"value": True},
        )
        self.client.put(
            "/api/v1/admin/settings/deposit_promo_percent",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"value": 10},
        )
        self.client.put(
            "/api/v1/admin/settings/deposit_promo_min_vnd",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"value": 200000},
        )

        # 2. Khách tạo lệnh nạp 300.000đ
        dep_res = self.client.post(
            "/api/v1/wallet/deposits",
            headers={"Authorization": f"Bearer {cust_token}"},
            json={"amount_vnd": 300000},
        )
        self.assertEqual(dep_res.status_code, 201)
        code = dep_res.json()["deposit_code"]

        # 3. Webhook ngân hàng bắn tín hiệu nạp thành công 300.000đ
        wh_res = self.client.post(
            "/api/v1/webhooks/bank",
            json={
                "id": f"TX_PROMO_{uuid4().hex[:8]}",
                "amount": 300000,
                "content": f"Chuyen tien {code}",
            },
        )
        self.assertEqual(wh_res.status_code, 200)
        self.assertEqual(wh_res.json()["bonus_amount"], 30000)  # 10% của 300k = 30k

        # 4. Kiểm tra số dư ví khách hàng: 300.000đ + 30.000đ = 330.000đ
        w_res = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {cust_token}"})
        self.assertEqual(w_res.status_code, 200)
        self.assertEqual(w_res.json()["balance_vnd"], 330000)

        # 5. Kiểm tra giao dịch ví có ghi nhận BONUS với tag DEPOSIT_PROMO
        txs = w_res.json()["transactions"]
        bonus_tx = next((t for t in txs if t["tx_type"] == "BONUS"), None)
        self.assertIsNotNone(bonus_tx)
        self.assertEqual(bonus_tx["amount_vnd"], 30000)
        self.assertEqual(bonus_tx["tag"], "DEPOSIT_PROMO")

    def test_02_deposit_below_min_no_bonus(self):
        """Khách nạp dưới mốc tối thiểu: chỉ cộng tiền gốc, không cộng thưởng."""
        cust_token, _ = self._create_user(f"cust_p6_below_{uuid4().hex[:6]}@example.com", Role.CUSTOMER)

        # Nạp 100.000đ (dưới mốc 200.000đ)
        dep_res = self.client.post(
            "/api/v1/wallet/deposits",
            headers={"Authorization": f"Bearer {cust_token}"},
            json={"amount_vnd": 100000},
        )
        code = dep_res.json()["deposit_code"]

        wh_res = self.client.post(
            "/api/v1/webhooks/bank",
            json={
                "id": f"TX_BELOW_{uuid4().hex[:8]}",
                "amount": 100000,
                "content": f"Chuyen tien {code}",
            },
        )
        self.assertEqual(wh_res.status_code, 200)
        self.assertEqual(wh_res.json().get("bonus_amount", 0), 0)

        w_res = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {cust_token}"})
        self.assertEqual(w_res.json()["balance_vnd"], 100000)

    def test_03_affiliate_registration_and_referral_tracking(self):
        """Người dùng đăng ký qua mã giới thiệu: ghi nhận liên kết CTV và hiển thị dashboard."""
        referrer_token, referrer_id = self._create_user(f"referrer_{uuid4().hex[:6]}@example.com", Role.CUSTOMER)

        # 1. Lấy thông tin Dashboard Affiliate của người giới thiệu
        ref_dash = self.client.get("/api/v1/affiliate/me", headers={"Authorization": f"Bearer {referrer_token}"})
        self.assertEqual(ref_dash.status_code, 200)
        ref_code = ref_dash.json()["referral_code"]
        self.assertTrue(bool(ref_code))
        self.assertEqual(ref_dash.json()["total_referred_users"], 0)

        # 2. Khách mới đăng ký bằng ref_code
        new_cust_token, new_cust_id = self._create_user(
            f"referred_user_{uuid4().hex[:6]}@example.com",
            Role.CUSTOMER,
            referral_code=ref_code,
        )

        # 3. Kiểm tra Dashboard của người giới thiệu: số người đã giới thiệu tăng lên 1
        ref_dash_after = self.client.get("/api/v1/affiliate/me", headers={"Authorization": f"Bearer {referrer_token}"})
        self.assertEqual(ref_dash_after.json()["total_referred_users"], 1)

    def test_04_affiliate_commission_payout_on_checkout(self):
        """Khách mua phần mềm: người giới thiệu tự động nhận hoa hồng 10% vào ví."""
        admin_token, _ = self._create_user(f"admin_aff_check_{uuid4().hex[:6]}@example.com", Role.ADMIN)
        product_id, plan_id = self._setup_product_and_plan(admin_token, price_vnd=200000)

        # Đảm bảo affiliate đang bật với 10%
        self.client.put(
            "/api/v1/admin/settings/affiliate_enabled",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"value": True},
        )
        self.client.put(
            "/api/v1/admin/settings/affiliate_commission_percent",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"value": 10},
        )

        # 1. Người giới thiệu khởi đầu với ví = 0đ
        referrer_token, referrer_id = self._create_user(f"ref_payout_{uuid4().hex[:6]}@example.com", Role.CUSTOMER, balance=0)
        ref_dash = self.client.get("/api/v1/affiliate/me", headers={"Authorization": f"Bearer {referrer_token}"})
        ref_code = ref_dash.json()["referral_code"]

        # 2. Người được giới thiệu nạp 200.000đ và thanh toán gói phần mềm
        buyer_token, _ = self._create_user(
            f"buyer_aff_{uuid4().hex[:6]}@example.com",
            Role.CUSTOMER,
            balance=200000,
            referral_code=ref_code,
        )

        checkout_res = self.client.post(
            "/api/v1/orders/checkout",
            headers={"Authorization": f"Bearer {buyer_token}"},
            json={
                "product_id": product_id,
                "plan_id": plan_id,
                "order_type": "NEW",
            },
        )
        self.assertEqual(checkout_res.status_code, 201)

        # 3. Kiểm tra ví người giới thiệu: Tự động nhận 10% của 200.000đ = 20.000đ!
        w_ref = self.client.get("/api/v1/wallet", headers={"Authorization": f"Bearer {referrer_token}"})
        self.assertEqual(w_ref.status_code, 200)
        self.assertEqual(w_ref.json()["balance_vnd"], 20000)

        txs = w_ref.json()["transactions"]
        aff_tx = next((t for t in txs if t["tx_type"] == "AFFILIATE_COMMISSION"), None)
        self.assertIsNotNone(aff_tx)
        self.assertEqual(aff_tx["amount_vnd"], 20000)
        self.assertEqual(aff_tx["tag"], "AFFILIATE")

        # 4. Kiểm tra Dashboard Affiliate của người giới thiệu
        ref_dash_end = self.client.get("/api/v1/affiliate/me", headers={"Authorization": f"Bearer {referrer_token}"})
        self.assertEqual(ref_dash_end.json()["total_commission_earned_vnd"], 20000)
        self.assertEqual(len(ref_dash_end.json()["recent_commissions"]), 1)
        self.assertEqual(ref_dash_end.json()["recent_commissions"][0]["commission_amount_vnd"], 20000)

        # 5. Kiểm tra Admin Panel Affiliate APIs
        admin_comms = self.client.get(
            "/api/v1/admin/affiliate/commissions",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(admin_comms.status_code, 200)
        self.assertTrue(len(admin_comms.json()) >= 1)

        admin_stats = self.client.get(
            "/api/v1/admin/affiliate/stats",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(admin_stats.status_code, 200)
        self.assertTrue(admin_stats.json()["total_commissions_paid_vnd"] >= 20000)
        self.assertTrue(admin_stats.json()["total_referral_orders"] >= 1)


if __name__ == "__main__":
    unittest.main()
