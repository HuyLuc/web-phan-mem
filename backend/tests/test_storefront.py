"""Run from backend with python -m unittest discover -s tests."""

import os
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


class StorefrontFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(temp.cleanup)
        from loguru import logger
        cls.addClassCleanup(logger.remove)
        db_url = f"sqlite+aiosqlite:///{Path(temp.name).as_posix()}/store.db"
        env = patch.dict(os.environ, {
            "APP_ENV": "development",
            "DATABASE_URL": db_url,
            "LOG_DIR": temp.name,
            "JWT_SECRET_KEY": secrets.token_hex(32),
            "TURNSTILE_SECRET_KEY": "",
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

    def test_customer_and_catalog_lifecycle(self):
        client = self.client
        account = {"email": "owner@example.com", "password": secrets.token_urlsafe(24), "full_name": "Chủ cửa hàng"}
        response = client.post("/api/v1/auth/register", json=account)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertTrue(response.headers["x-trace-id"])
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        old_cookie = client.cookies.get("refresh")
        rotated = client.post("/api/v1/auth/refresh")
        self.assertEqual(rotated.status_code, 200)
        replay = client.post("/api/v1/auth/refresh", headers={"Cookie": f"refresh={old_cookie}"})
        self.assertEqual(replay.status_code, 401)
        headers = {"Authorization": "Bearer " + rotated.json()["access_token"]}
        self.assertEqual(client.get("/api/v1/admin/products", headers=headers).status_code, 403)
        subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", account["email"]], check=True)
        product = {"name": "Sản phẩm", "slug": "san-pham", "short_description": "Kiểm thử",
                   "content_md": "## Giới thiệu", "is_free": False, "status": "draft"}
        result = client.post("/api/v1/admin/products", headers=headers, json=product)
        self.assertEqual(result.status_code, 201, result.text)
        product_id = result.json()["id"]
        self.assertEqual(client.get("/api/v1/products/san-pham").status_code, 404)
        product["status"] = "published"
        self.assertEqual(client.put(f"/api/v1/admin/products/{product_id}", headers=headers, json=product).status_code, 200)
        plan = {"name": "Một tháng", "code": "monthly", "price_vnd": 49000, "duration_days": 30,
                "max_devices": 1, "is_active": True}
        result = client.post(f"/api/v1/admin/products/{product_id}/plans", headers=headers, json=plan)
        self.assertEqual(result.status_code, 201, result.text)
        paid_list = client.get("/api/v1/products?is_free=false").json()
        self.assertTrue(any(p["slug"] == "san-pham" and p["plans"][0]["price_vnd"] == 49000 for p in paid_list))
        free_list = client.get("/api/v1/products?is_free=true").json()
        self.assertFalse(any(p["slug"] == "san-pham" for p in free_list))
        self.assertEqual(client.get("/api/v1/products/san-pham/download").status_code, 400)
        original = client.get("/api/v1/public/config").json()
        self.assertFalse(original["maintenance_mode"])
        saved = client.put("/api/v1/admin/settings/maintenance_mode", headers=headers, json={"value": True})
        self.assertEqual(saved.status_code, 200)
        self.assertTrue(client.get("/api/v1/public/config").json()["maintenance_mode"])
        self.assertEqual(client.post("/api/v1/auth/logout").status_code, 200)
        self.assertEqual(client.post("/api/v1/auth/refresh").status_code, 401)
        self.assertEqual(client.post("/api/v1/auth/login", json=account).status_code, 200)

    def test_auth_edge_cases(self):
        client = self.client
        # Mật khẩu ngắn dưới 10 ký tự -> 422
        bad_req = {"email": "short@example.com", "password": "123", "full_name": "Nguyen Van A"}
        res = client.post("/api/v1/auth/register", json=bad_req)
        self.assertEqual(res.status_code, 422)

        # Đăng ký tài khoản hợp lệ
        valid_user = {"email": "user2@example.com", "password": "SuperSecurePassword123!", "full_name": "User Hai"}
        res = client.post("/api/v1/auth/register", json=valid_user)
        self.assertEqual(res.status_code, 201)

        # Trùng lặp email -> 409
        dup_res = client.post("/api/v1/auth/register", json=valid_user)
        self.assertEqual(dup_res.status_code, 409)

        # Đăng nhập sai mật khẩu -> 401
        wrong_pwd = client.post("/api/v1/auth/login", json={"email": "user2@example.com", "password": "WrongPassword"})
        self.assertEqual(wrong_pwd.status_code, 401)

        # Đăng nhập email không tồn tại -> 401
        unknown = client.post("/api/v1/auth/login", json={"email": "nobody@example.com", "password": "SuperSecurePassword123!"})
        self.assertEqual(unknown.status_code, 401)

    def test_admin_and_catalog_validation(self):
        client = self.client
        admin_acc = {"email": "admin_test@example.com", "password": "AdminPassword12345!", "full_name": "Admin Tester"}
        res = client.post("/api/v1/auth/register", json=admin_acc)
        self.assertEqual(res.status_code, 201)
        subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", admin_acc["email"]], check=True)

        token = res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Tạo sản phẩm miễn phí thành công
        free_prod = {
            "name": "App Mien Phi", "slug": "app-mien-phi", "short_description": "Mo ta",
            "content_md": "## Noi dung", "is_free": True, "status": "published"
        }
        res_prod = client.post("/api/v1/admin/products", headers=headers, json=free_prod)
        self.assertEqual(res_prod.status_code, 201)

        # Trùng lặp slug sản phẩm -> 409
        res_dup_slug = client.post("/api/v1/admin/products", headers=headers, json=free_prod)
        self.assertEqual(res_dup_slug.status_code, 409)

        # Tải app miễn phí khi chưa có release -> 404
        dl_res = client.get("/api/v1/products/app-mien-phi/download")
        self.assertEqual(dl_res.status_code, 404)

        # Thêm gói bản quyền không hợp lệ (giá âm) -> 422
        bad_plan = {"name": "Goi am", "code": "invalid_plan", "price_vnd": -1000, "duration_days": 30, "max_devices": 1, "is_active": True}
        plan_res = client.post(f"/api/v1/admin/products/{res_prod.json()['id']}/plans", headers=headers, json=bad_plan)
        self.assertEqual(plan_res.status_code, 422)

    def test_cli_features(self):
        # promote-admin với email không tồn tại phải báo lỗi (exit code 2)
        res = subprocess.run([sys.executable, "-m", "app.cli", "promote-admin", "fake_email@domain.com"], capture_output=True, text=True)
        self.assertEqual(res.returncode, 2)
        self.assertIn("Không tìm thấy tài khoản", res.stderr)

        # seed-catalog chạy thành công
        seed_res = subprocess.run([sys.executable, "-m", "app.cli", "seed-catalog"], capture_output=True, text=True)
        self.assertEqual(seed_res.returncode, 0)

        # settings set và get qua CLI
        set_res = subprocess.run([sys.executable, "-m", "app.cli", "settings", "set", "support_email", '"hotro@cuahang.vn"'], capture_output=True, text=True)
        self.assertEqual(set_res.returncode, 0)
        get_res = subprocess.run([sys.executable, "-m", "app.cli", "settings", "get", "support_email"], capture_output=True, text=True)
        self.assertEqual(get_res.returncode, 0)
        self.assertIn("hotro@cuahang.vn", get_res.stdout)
