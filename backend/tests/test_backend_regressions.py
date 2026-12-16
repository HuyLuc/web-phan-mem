"""Regression checks for checkout boundaries and license delivery."""
from installer_fixture import add_installer
import asyncio
from datetime import datetime, timedelta, timezone
from uuid import UUID

import pytest
from unittest.mock import AsyncMock
from fastapi.testclient import TestClient
from sqlalchemy import select


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{tmp_path.as_posix()}/regression.db")
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("JWT_SECRET_KEY", "regression-test-signing-key-32-characters")
    monkeypatch.setenv("TURNSTILE_SECRET_KEY", "")
    monkeypatch.setenv("BANK_WEBHOOK_SECRET", "regression-webhook-secret")
    monkeypatch.setenv("LOG_DIR", str(tmp_path))
    from app.config import get_settings
    get_settings.cache_clear()
    from app import db
    from app.main import app
    from app.models import Base, License, Product, ProductPlan, User, Wallet, SystemSetting
    from app.settings_service import settings_service
    engine = db.configure_db()
    settings_service._expires = 0

    async def seed():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with db.SessionLocal() as session:
            user = User(email="regression@example.com", full_name="Regression", role="admin", is_active=True)
            product = Product(slug="regression", name="Regression", short_description="Test", content_md="", status="published", is_free=False)
            other = Product(slug="other-regression", name="Other", short_description="Test", content_md="", status="published", is_free=False)
            session.add_all([user, product, other])
            await session.flush()
            plan = ProductPlan(product_id=product.id, code="monthly", name="Monthly", price_vnd=10000, duration_days=30, max_devices=1, is_active=True)
            foreign = ProductPlan(product_id=other.id, code="monthly", name="Other monthly", price_vnd=100, duration_days=30, max_devices=1, is_active=True)
            session.add_all([plan, foreign])
            await session.flush()
            lic = License(user_id=user.id, product_id=product.id, plan_id=plan.id, license_key="REGRESSION-KEY-123456", status="active", max_devices=1, expires_at=datetime.now(timezone.utc) + timedelta(days=30))
            session.add_all([lic, Wallet(user_id=user.id, balance_vnd=100000), SystemSetting(key="offline_grace_days", value=2, description="Regression setting")])
            await session.commit()
            return user.id, plan.id, foreign.id, lic.id, lic.license_key, product.id

    ids = asyncio.run(seed())
    from app.auth import signature_key
    import jwt
    token = jwt.encode({"sub": str(ids[0]), "iss": "storefront", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}, signature_key(), algorithm="HS256")
    with TestClient(app) as client:
        yield client, {"Authorization": f"Bearer {token}"}, ids
    asyncio.run(engine.dispose())
    settings_service._expires = 0
    get_settings.cache_clear()


@pytest.mark.parametrize("kind", ["RENEWAL", "UPGRADE"])
def test_checkout_rejects_cross_product_license(store, kind):
    client, headers, ids = store
    result = client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(ids[2]), "order_type": kind, "target_license_id": str(ids[3])})
    assert result.status_code == 400
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000
    lic = client.get("/api/v1/licenses/my-licenses", headers=headers).json()[0]
    assert lic["plan_id"] == str(ids[1])


def test_refund_cannot_be_undone_by_renewal(store):
    client, headers, ids = store
    add_installer(ids[5])
    order = client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(ids[1])}).json()
    refund = client.post(f"/api/v1/admin/orders/{order['id']}/refund", headers=headers, json={"refund_method": "WALLET", "refund_reason": "Regression refund"})
    assert refund.status_code == 200
    licenses = client.get("/api/v1/licenses/my-licenses", headers=headers).json()
    lic = next(item for item in licenses if item["license_key"] == order["license_key"])
    response = client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(ids[1]), "order_type": "RENEWAL", "target_license_id": lic["id"]})
    assert response.status_code == 400
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000
    assert client.post(f"/api/v1/admin/orders/{order['id']}/refund", headers=headers, json={"refund_method": "WALLET", "refund_reason": "Repeat refund"}).status_code == 400


def test_purchase_ledger_references_order(store):
    client, headers, ids = store
    add_installer(ids[5])
    result = client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(ids[1])})
    assert result.status_code == 201
    from app import db
    from app.models import WalletTransaction
    async def reference():
        async with db.SessionLocal() as session:
            return await session.scalar(select(WalletTransaction.reference_id).where(WalletTransaction.user_id == ids[0]))
    assert asyncio.run(reference()) == UUID(result.json()["id"])


def test_offline_grace_uses_dynamic_setting(store):
    client, _, ids = store
    body = {"license_key": ids[4], "hwid": "regression-device"}
    for route in ("activate", "validate"):
        response = client.post(f"/api/v1/licenses/{route}", json=body)
        assert response.status_code == 200
        payload = response.json()["payload"]
        assert payload["offline_grace_until"] - payload["issued_at"] == 2 * 86400


def test_outgoing_webhook_never_credits_wallet(store):
    client, headers, _ = store
    response = client.post("/api/v1/webhooks/bank", headers={"X-Webhook-Secret": "regression-webhook-secret"}, json={"id": "outgoing", "transferType": "out", "amount": 50000, "content": "NAPABCDEFGH"})
    assert response.status_code == 200
    assert response.json()["status"] == "ignored"
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000


@pytest.mark.parametrize("payload", [[], {"transactions": [None]}, {"transactions": {"id": 1}}])
def test_malformed_webhook_is_validation_error(store, payload):
    client, _, _ = store
    result = client.post("/api/v1/webhooks/bank", headers={"X-Webhook-Secret": "regression-webhook-secret"}, json=payload)
    assert result.status_code == 422


def test_production_webhook_requires_secret(store, monkeypatch):
    from app.config import get_settings
    from app.wallet import verify_webhook_token
    from fastapi import HTTPException
    monkeypatch.setattr(get_settings(), "app_env", "production")
    monkeypatch.setattr(get_settings(), "bank_webhook_secret", None)
    with pytest.raises(HTTPException) as error:
        verify_webhook_token(None, None)
    assert error.value.status_code == 503


def test_free_download_does_not_require_account(store):
    client, _, ids = store
    from app import db
    from app.models import Product, Release, ReleaseAsset
    async def publish():
        async with db.SessionLocal() as session:
            product = await session.get(Product, ids[5])
            product.is_free = True
            release = Release(product_id=product.id, version="1.0.0", changelog_md="", is_published=True, published_at=datetime.now(timezone.utc))
            session.add(release)
            await session.flush()
            session.add(ReleaseAsset(release_id=release.id, platform="windows-x86_64", file_type="installer", file_size_bytes=1, sha256_hash="a" * 64, r2_object_key="releases/regression/setup.exe"))
            await session.commit()
    asyncio.run(publish())
    assert client.get("/api/v1/products/regression/downloads/windows-x86_64").status_code == 200


@pytest.mark.parametrize("key", [None, "invalid-key"])
def test_production_never_generates_replacement_signing_key(store, monkeypatch, key):
    client, headers, ids = store
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "app_env", "production")
    monkeypatch.setattr(get_settings(), "ed25519_private_key_hex", key)
    result = client.post("/api/v1/licenses/activate", json={"license_key": ids[4], "hwid": "bad-signing-key-device"})
    assert result.status_code == 503
    devices = client.get(f"/api/v1/licenses/{ids[3]}/devices", headers=headers)
    assert devices.status_code == 200
    assert devices.json() == []


def test_webhook_matches_configured_deposit_prefix(store):
    client, headers, _ = store
    from app import db
    from app.models import SystemSetting
    from app.settings_service import settings_service
    async def configure_prefix():
        async with db.SessionLocal() as session:
            session.add(SystemSetting(key="deposit_code_prefix", value="TOPUP", description="Regression prefix"))
            await session.commit()
    asyncio.run(configure_prefix())
    settings_service._expires = 0
    deposit = client.post("/api/v1/wallet/deposits", headers=headers, json={"amount_vnd": 50000})
    assert deposit.status_code == 201
    code = deposit.json()["deposit_code"]
    assert code.startswith("TOPUP")
    response = client.post("/api/v1/webhooks/bank", headers={"X-Webhook-Secret": "regression-webhook-secret"}, json={"id": "configured-prefix", "amount": 50000, "content": code})
    assert response.status_code == 200
    assert response.json()["credited_amount"] == 50000
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 150000


@pytest.mark.parametrize("lifetime", [False, True])
def test_upgrade_rejects_downgrade_and_lifetime_conversion(store, lifetime):
    client, headers, ids = store
    from app import db
    from app.models import ProductPlan, License
    async def prepare():
        async with db.SessionLocal() as session:
            if lifetime:
                old_plan = await session.get(ProductPlan, ids[1])
                old_plan.duration_days = None
                license_item = await session.get(License, ids[3])
                license_item.expires_at = None
            target = ProductPlan(product_id=ids[5], code="target", name="Target", price_vnd=20000 if lifetime else 100, duration_days=30, max_devices=1, is_active=True)
            session.add(target)
            await session.commit()
            return target.id
    plan_id = asyncio.run(prepare())
    result = client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(plan_id), "order_type": "UPGRADE", "target_license_id": str(ids[3])})
    assert result.status_code == 400
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000


@pytest.mark.parametrize("remaining_days, reminder_days, expected", [
    (4.5, [5, 1], 5), (0.5, [5, 1], 1), (1.5, [5, 1], None),
    (5.5, [5, 1], None), (-1, [5, 1], None),
    (6.5, [7], 7), (4.5, [], None),
])
def test_renewal_reminder_utc_boundaries(store, monkeypatch, remaining_days, reminder_days, expected):
    client, headers, ids = store
    from app import admin, db
    from app.models import License, SystemSetting
    from app.settings_service import settings_service
    frozen_now = datetime.now(timezone.utc)

    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return frozen_now if tz is not None else frozen_now.replace(tzinfo=None)

    async def prepare():
        async with db.SessionLocal() as session:
            license_item = await session.get(License, ids[3])
            license_item.expires_at = frozen_now + timedelta(days=remaining_days)
            session.add(SystemSetting(key="renewal_remind_days", value=reminder_days, description="Regression"))
            await session.commit()

    asyncio.run(prepare())
    settings_service._expires = 0
    monkeypatch.setattr(admin, "datetime", FrozenDatetime)
    send = AsyncMock(return_value=True)
    monkeypatch.setattr(admin.email_service, "send_renewal_reminder", send)
    response = client.post("/api/v1/admin/cron/check-expiring-licenses", headers=headers)
    assert response.status_code == 200
    assert response.json()["reminded_count"] == (0 if expected is None else 1)
    if expected is None:
        send.assert_not_awaited()
    else:
        send.assert_awaited_once()
        assert send.call_args.kwargs["days_left"] == expected
        assert send.call_args.kwargs["license_key"] == ids[4]
