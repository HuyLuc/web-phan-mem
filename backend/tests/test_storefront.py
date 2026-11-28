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

        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        from loguru import logger
        cls.addClassCleanup(logger.remove)
        env = patch.dict(os.environ, {
            "APP_ENV": "development",
            "DATABASE_URL": f"sqlite+aiosqlite:///{Path(temp.name).as_posix()}/store.db",
            "LOG_DIR": temp.name,
            "JWT_SECRET_KEY": secrets.token_hex(32),
            "TURNSTILE_SECRET_KEY": "",
        })
        env.start()
        cls.addClassCleanup(env.stop)
        subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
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
        self.assertEqual(client.get("/api/v1/products?is_free=false").json()[0]["plans"][0]["price_vnd"], 49000)
        self.assertEqual(client.get("/api/v1/products?is_free=true").json(), [])
        self.assertEqual(client.get("/api/v1/products/san-pham/download").status_code, 400)
        original = client.get("/api/v1/public/config").json()
        self.assertFalse(original["maintenance_mode"])
        saved = client.put("/api/v1/admin/settings/maintenance_mode", headers=headers, json={"value": True})
        self.assertEqual(saved.status_code, 200)
        self.assertTrue(client.get("/api/v1/public/config").json()["maintenance_mode"])
        self.assertEqual(client.post("/api/v1/auth/logout").status_code, 200)
        self.assertEqual(client.post("/api/v1/auth/refresh").status_code, 401)
        self.assertEqual(client.post("/api/v1/auth/login", json=account).status_code, 200)
