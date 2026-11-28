import os
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


class WalletAndWebhookFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(temp.cleanup)
        from loguru import logger
        cls.addClassCleanup(logger.remove)

        cls.webhook_secret = secrets.token_hex(16)
        db_url = f"sqlite+aiosqlite:///{Path(temp.name).as_posix()}/wallet_test.db"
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
        # Register a test customer
        self.user_email = f"customer_{secrets.token_hex(4)}@example.com"
        reg = self.client.post("/api/v1/auth/register", json={
            "email": self.user_email,
            "password": "Password12345!",
            "full_name": "Nguyen Khach",
        })
        self.assertEqual(reg.status_code, 201)
        self.token = reg.json()["access_token"]
        self.headers = {"Authorization": f"Bearer {self.token}"}

    def test_deposit_and_webhook_lifecycle(self):
        client = self.client
        headers = self.headers

        # 1. Kiểm tra ví ban đầu
        wallet = client.get("/api/v1/wallet", headers=headers).json()
        self.assertEqual(wallet["balance_vnd"], 0)
        self.assertEqual(len(wallet["transactions"]), 0)

        # 2. Tạo lệnh nạp dưới mức tối thiểu (< 10.000đ) -> 400
        res = client.post("/api/v1/wallet/deposits", headers=headers, json={"amount_vnd": 5000})
        self.assertEqual(res.status_code, 400)

        # 3. Tạo lệnh nạp hợp lệ (50.000đ)
        res = client.post("/api/v1/wallet/deposits", headers=headers, json={"amount_vnd": 50000})
        self.assertEqual(res.status_code, 201)
        deposit = res.json()
        deposit_id = deposit["id"]
        code = deposit["deposit_code"]
        self.assertTrue(code.startswith("NAP"))
        self.assertEqual(deposit["expected_amount_vnd"], 50000)
        self.assertEqual(deposit["status"], "PENDING")

        # 4. Kiểm tra lấy thông tin lệnh nạp
        get_dep = client.get(f"/api/v1/wallet/deposits/{deposit_id}", headers=headers)
        self.assertEqual(get_dep.status_code, 200)

        # 5. Giả lập Webhook ngân hàng khớp chuẩn (MATCHED)
        bank_tx_1 = f"TX_{secrets.token_hex(6)}"
        webhook_headers = {"Authorization": f"Bearer {self.webhook_secret}"}
        payload_1 = {
            "id": bank_tx_1,
            "amount": 50000,
            "description": f"Chuyen tien {code} thanh toan",
        }
        wb_res = client.post("/api/v1/webhooks/bank", headers=webhook_headers, json=payload_1)
        self.assertEqual(wb_res.status_code, 200)
        self.assertEqual(wb_res.json()["status"], "success")
        self.assertEqual(wb_res.json()["match_status"], "MATCHED")

        # Xác minh số dư ví đã được cộng đúng 50.000đ
        wallet_after = client.get("/api/v1/wallet", headers=headers).json()
        self.assertEqual(wallet_after["balance_vnd"], 50000)
        self.assertEqual(len(wallet_after["transactions"]), 1)
        self.assertEqual(wallet_after["transactions"][0]["amount_vnd"], 50000)

        # Xác minh lệnh nạp chuyển sang PAID
        dep_paid = client.get(f"/api/v1/wallet/deposits/{deposit_id}", headers=headers).json()
        self.assertEqual(dep_paid["status"], "PAID")
        self.assertEqual(dep_paid["actual_amount_vnd"], 50000)

        # 6. Kiểm tra Idempotency: Gửi lại webhook trùng mã giao dịch ngân hàng
        dup_res = client.post("/api/v1/webhooks/bank", headers=webhook_headers, json=payload_1)
        self.assertEqual(dup_res.status_code, 200)
        self.assertEqual(dup_res.json()["status"], "duplicate")
        # Số dư không được cộng lần 2
        self.assertEqual(client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"], 50000)

        # 7. Kịch bản 5: Quét lại mã QR cũ (REUSED_QR)
        bank_tx_reused = f"TX_{secrets.token_hex(6)}"
        payload_reused = {
            "id": bank_tx_reused,
            "amount": 30000,
            "description": f"Ung dung {code} chuyen them lan 2",
        }
        reused_res = client.post("/api/v1/webhooks/bank", headers=webhook_headers, json=payload_reused)
        self.assertEqual(reused_res.status_code, 200)
        self.assertEqual(reused_res.json()["status"], "reused_qr")

        # Số dư tăng thêm 30.000đ -> 80.000đ
        self.assertEqual(client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"], 80000)

    def test_webhook_mismatch_amount(self):
        client = self.client
        headers = self.headers
        webhook_headers = {"Authorization": f"Bearer {self.webhook_secret}"}

        # Tạo lệnh nạp 100.000đ
        res = client.post("/api/v1/wallet/deposits", headers=headers, json={"amount_vnd": 100000})
        self.assertEqual(res.status_code, 201)
        code = res.json()["deposit_code"]
        dep_id = res.json()["id"]

        # Khách sửa số tiền chuyển khoản thành 70.000đ (thực nhận 70.000đ)
        bank_tx = f"TX_{secrets.token_hex(6)}"
        payload = {
            "id": bank_tx,
            "amount": 70000,
            "description": f"CK {code}",
        }
        wb_res = client.post("/api/v1/webhooks/bank", headers=webhook_headers, json=payload)
        self.assertEqual(wb_res.status_code, 200)
        self.assertEqual(wb_res.json()["status"], "success")
        self.assertEqual(wb_res.json()["match_status"], "MISMATCH_AMOUNT")

        # Ví phải được cộng ĐÚNG số tiền thực nhận (70.000đ)
        self.assertEqual(client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"], 70000)

        # Trạng thái lệnh nạp là PAID_MISMATCH
        dep = client.get(f"/api/v1/wallet/deposits/{dep_id}", headers=headers).json()
        self.assertEqual(dep["status"], "PAID_MISMATCH")
        self.assertEqual(dep["actual_amount_vnd"], 70000)

    def test_unmatched_webhook_and_admin_manual_credit(self):
        client = self.client
        webhook_headers = {"Authorization": f"Bearer {self.webhook_secret}"}

        # 1. Webhook không có mã nạp (khách quên ghi nội dung)
        bank_tx_unmatched = f"TX_UNMATCHED_{secrets.token_hex(6)}"
        unmatched_payload = {
            "id": bank_tx_unmatched,
            "amount": 150000,
            "description": "Nguyen Van A chuyen tien mua phan mem",
        }
        wb_res = client.post("/api/v1/webhooks/bank", headers=webhook_headers, json=unmatched_payload)
        self.assertEqual(wb_res.status_code, 200)
        self.assertEqual(wb_res.json()["status"], "unmatched")

        # 2. Tạo tài khoản Admin để vào tab đối soát
        admin_email = f"admin_{secrets.token_hex(4)}@example.com"
        reg_admin = client.post("/api/v1/auth/register", json={
            "email": admin_email,
            "password": "AdminPassword123!",
            "full_name": "Quan Tri Vien",
        })
        self.assertEqual(reg_admin.status_code, 201)
        subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", admin_email], check=True)
        admin_token = reg_admin.json()["access_token"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # 3. Admin tra cứu danh sách webhook logs
        logs = client.get("/api/v1/admin/webhooks?match_status=UNMATCHED", headers=admin_headers).json()
        matched_log = next((l for l in logs if l["external_tx_ref"] == bank_tx_unmatched), None)
        self.assertIsNotNone(matched_log)

        # 4. Admin cộng tiền thủ công vào ví khách hàng sau khi đối soát
        credit_req = {
            "user_email": self.user_email,
            "amount_vnd": 150000,
            "admin_note": "Khách chuyển khoản đúng STK nhưng quên ghi mã NAP, đã gửi sao kê",
        }
        credit_res = client.post(
            f"/api/v1/admin/webhooks/{matched_log['id']}/manual-credit",
            headers=admin_headers,
            json=credit_req,
        )
        self.assertEqual(credit_res.status_code, 200)

        # 5. Xác minh ví khách hàng được cộng 150.000đ
        wallet = client.get("/api/v1/wallet", headers=self.headers).json()
        self.assertEqual(wallet["balance_vnd"], 150000)
        self.assertEqual(wallet["transactions"][0]["tx_type"], "ADMIN_ADJUST")
        self.assertIn("MANUAL_CREDIT", wallet["transactions"][0]["tag"])
