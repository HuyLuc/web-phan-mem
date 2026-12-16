from installer_fixture import add_installer
import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from test_backend_regressions import store


def run_db(job):
    from app import db
    async def execute():
        async with db.SessionLocal() as session:
            result = await job(session)
            await session.commit()
            return result
    return asyncio.run(execute())


def test_manual_license_management_has_audit_and_preserves_wallet(store):
    client, headers, ids = store
    response = client.post("/api/v1/admin/licenses/manual", headers=headers,
        json={"user_email": "regression@example.com", "plan_id": str(ids[1]), "admin_note": "Tặng reviewer"})
    assert response.status_code == 201, response.text
    record = response.json()
    assert record["performed_by"] == str(ids[0])
    assert record["max_devices"] == 1
    key = record["license_key"]
    extended = client.post(f"/api/v1/admin/licenses/{record['id']}/extend", headers=headers, json={"days": 7, "admin_note": "Hỗ trợ khách"})
    assert extended.status_code == 200
    assert extended.json()["license_key"] == key
    assert datetime.fromisoformat(extended.json()["expires_at"]) > datetime.fromisoformat(record["expires_at"])
    activated = client.post("/api/v1/licenses/activate", json={"license_key": key, "hwid": "admin-test-device"})
    assert activated.status_code == 200
    devices = client.get(f"/api/v1/admin/licenses/{record['id']}/activations", headers=headers).json()
    assert len(devices) == 1
    assert "hwid" not in devices[0]
    route = f"/api/v1/admin/licenses/{record['id']}/activations/{devices[0]['id']}/revoke"
    for _ in range(2):
        assert client.post(route, headers=headers, json={"admin_note": "Gỡ máy cũ"}).status_code == 200
    assert client.post(f"/api/v1/admin/licenses/{record['id']}/revoke", headers=headers, json={"admin_note": "Thu hồi cấp thử"}).json()["status"] == "revoked"
    assert client.post(f"/api/v1/admin/licenses/{record['id']}/extend", headers=headers, json={"days": 1, "admin_note": "Không cho phép"}).status_code == 400
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000
    from app.models import AuditLog
    async def audit_count(session):
        return await session.scalar(select(func.count(AuditLog.id)).where(AuditLog.actor_id == ids[0]))
    assert run_db(audit_count) == 5


def test_admin_rbac_and_required_notes(store):
    client, headers, ids = store
    assert client.post("/api/v1/admin/licenses/manual", json={"user_email": "regression@example.com", "plan_id": str(ids[1]), "admin_note": "Test"}).status_code == 401
    assert client.post("/api/v1/admin/licenses/manual", headers=headers, json={"user_email": "regression@example.com", "plan_id": str(ids[1])}).status_code == 422
    from app.models import User
    async def demote(session):
        (await session.get(User, ids[0])).role = "customer"
    run_db(demote)
    routes = [("GET", "/api/v1/admin/licenses"), ("GET", "/api/v1/admin/support/search?q=regression"),
        ("GET", "/api/v1/admin/deposits"), ("GET", "/api/v1/admin/reports/deposits/export-csv"),
        ("GET", "/api/v1/admin/dashboard"), ("POST", "/api/v1/admin/wallets/adjust")]
    for method, route in routes:
        assert client.request(method, route, headers=headers).status_code == 403


def test_manual_credit_uses_original_reference_and_amount_and_rejects_replay(store):
    client, headers, ids = store
    from app.models import WebhookLog, WalletTransaction
    async def seed(session):
        log = WebhookLog(provider="bank", external_tx_ref="BANK-ASSIGN-1", raw_payload={"id": "BANK-ASSIGN-1", "amount": 50000, "transferType": "in", "content": "Sai noi dung"}, match_status="UNMATCHED")
        session.add(log)
        await session.flush()
        return log.id
    log_id = run_db(seed)
    route = f"/api/v1/admin/webhooks/{log_id}/manual-credit"
    body = {"user_email": "regression@example.com", "amount_vnd": 50001, "admin_note": "Đối soát xác minh"}
    assert client.post(route, headers=headers, json=body).status_code == 400
    body["amount_vnd"] = 50000
    response = client.post(route, headers=headers, json=body)
    assert response.status_code == 200, response.text
    assert response.json()["new_balance_vnd"] == 150000
    assert client.post(route, headers=headers, json=body).status_code == 409
    replay = client.post("/api/v1/webhooks/bank", headers={"X-Webhook-Secret": "regression-webhook-secret"}, json={"id": "BANK-ASSIGN-1", "amount": 50000, "content": "Sai noi dung"})
    assert replay.json()["status"] == "duplicate"
    async def tx(session):
        return await session.scalar(select(WalletTransaction).where(WalletTransaction.external_tx_ref == "BANK-ASSIGN-1"))
    result = run_db(tx)
    assert result.performed_by == ids[0]
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 150000


@pytest.mark.parametrize("payload", [{"amount": 50000, "transferType": "out"}, {"amount": 1.5}, {"amount": True}])
def test_manual_credit_rejects_invalid_bank_money(store, payload):
    client, headers, _ = store
    from app.models import WebhookLog
    async def seed(session):
        log = WebhookLog(provider="bank", external_tx_ref=uuid4().hex, raw_payload=payload, match_status="UNMATCHED")
        session.add(log)
        await session.flush()
        return log.id
    log_id = run_db(seed)
    response = client.post(f"/api/v1/admin/webhooks/{log_id}/manual-credit", headers=headers,
        json={"user_email": "regression@example.com", "amount_vnd": 50000, "admin_note": "Không được cộng"})
    assert response.status_code == 400


def test_search_telemetry_detail_status_and_date_filters(store):
    client, headers, ids = store
    from app.models import ClientErrorReport, DepositOrder
    now = datetime.now(timezone.utc)
    async def seed(session):
        report = ClientErrorReport(trace_id="ERR-TEST-LOOKUP", source="tauri_app", user_id=ids[0], error_summary="Regression report", log_payload="diagnostic log", status="open")
        deposit = DepositOrder(user_id=ids[0], deposit_code="NAPTESTLOOKUP", expected_amount_vnd=50000, status="PENDING", expires_at=now + timedelta(minutes=15))
        session.add_all([report, deposit])
        await session.flush()
        return report.id
    report_id = run_db(seed)
    for query in ("regression@example.com", ids[4], "ERR-TEST-LOOKUP", "NAPTESTLOOKUP"):
        response = client.get("/api/v1/admin/support/search", headers=headers, params={"q": query})
        assert response.status_code == 200
        result = response.json()
        assert result["users"][0]["id"] == str(ids[0])
        assert result["licenses"]
        assert result["reports"]
        assert "log_payload" not in result["reports"][0]
        assert "password_hash" not in result["users"][0]
    detail = client.get(f"/api/v1/admin/telemetry/reports/{report_id}", headers=headers)
    assert detail.json()["log_payload"] == "diagnostic log"
    changed = client.patch(f"/api/v1/admin/telemetry/reports/{report_id}", headers=headers, json={"status": "resolved"})
    assert changed.status_code == 200
    assert client.get("/api/v1/admin/telemetry/reports?status=open", headers=headers).json() == []
    future = (now + timedelta(days=1)).isoformat()
    for route in ("orders", "deposits", "wallet-transactions", "telemetry/reports"):
        assert client.get(f"/api/v1/admin/{route}", headers=headers, params={"from_date": future}).json() == []
        assert client.get(f"/api/v1/admin/{route}", headers=headers, params={"from_date": future, "to_date": now.isoformat()}).status_code == 422


def test_wallet_adjust_csv_escape_and_dashboard(store):
    client, headers, ids = store
    body = {"user_email": "regression@example.com", "amount_vnd": -100001, "admin_note": "Không đủ số dư"}
    assert client.post("/api/v1/admin/wallets/adjust", headers=headers, json=body).status_code == 400
    body.update(amount_vnd=10000, admin_note="=HYPERLINK(unsafe)")
    assert client.post("/api/v1/admin/wallets/adjust", headers=headers, json=body).status_code == 200
    csv = client.get("/api/v1/admin/reports/wallet-transactions/export-csv", headers=headers)
    assert csv.content.startswith(b"\xef\xbb\xbf")
    assert "'=HYPERLINK" in csv.content.decode("utf-8-sig")
    for kind in ("orders", "deposits", "wallet-transactions"):
        result = client.get(f"/api/v1/admin/reports/{kind}/export-csv", headers=headers)
        assert result.status_code == 200
        assert "attachment" in result.headers["content-disposition"]
        assert client.get(f"/api/v1/admin/reports/{kind}/export-csv", headers=headers, params={"from_date": "2030-01-01T00:00:00Z", "to_date": "2020-01-01T00:00:00Z"}).status_code == 422
    response = client.get("/api/v1/admin/dashboard", headers=headers)
    assert response.status_code == 200
    assert response.json()["active_licenses"] == 1


def test_reminder_failure_retry_durable_success_and_new_expiry(store, monkeypatch):
    client, headers, ids = store
    from app.models import License, LicenseReminder
    from app import reminders
    async def prepare(session):
        (await session.get(License, ids[3])).expires_at = datetime.now(timezone.utc) + timedelta(hours=12)
    run_db(prepare)
    send = AsyncMock(side_effect=[False, True, True])
    monkeypatch.setattr(reminders.email_service, "send_renewal_reminder", send)
    route = "/api/v1/admin/cron/check-expiring-licenses"
    first = client.post(route, headers=headers).json()
    assert first == {"ok": False, "reminded_count": 0, "failed_count": 1}
    second = client.post(route, headers=headers).json()
    assert second["reminded_count"] == 1
    assert client.post(route, headers=headers).json()["reminded_count"] == 0
    assert send.await_count == 2
    assert send.call_args_list[0].kwargs["idempotency_key"] == send.call_args_list[1].kwargs["idempotency_key"]
    async def state(session):
        record = await session.scalar(select(LicenseReminder))
        assert record.status == "sent" and record.attempts == 2
        (await session.get(License, ids[3])).expires_at += timedelta(minutes=1)
    run_db(state)
    assert client.post(route, headers=headers).json()["reminded_count"] == 1
    assert send.await_count == 3


def test_active_reminder_lease_blocks_another_sender(store, monkeypatch):
    client, headers, ids = store
    from app.models import License, LicenseReminder
    from app import reminders
    async def prepare(session):
        expiry = datetime.now(timezone.utc) + timedelta(hours=12)
        (await session.get(License, ids[3])).expires_at = expiry
        session.add(LicenseReminder(license_id=ids[3], expires_at=expiry, days_before=1, status="sending", attempts=1, claim_token=uuid4(), lease_until=datetime.now(timezone.utc) + timedelta(minutes=5)))
    run_db(prepare)
    send = AsyncMock(return_value=True)
    monkeypatch.setattr(reminders.email_service, "send_renewal_reminder", send)
    assert client.post("/api/v1/admin/cron/check-expiring-licenses", headers=headers).json()["reminded_count"] == 0
    send.assert_not_awaited()


def test_updater_omits_unsigned_release_and_upload_is_signed(store):
    client, headers, ids = store
    from app.models import Release, ReleaseAsset
    async def prepare(session):
        release = Release(product_id=ids[5], version="2.0.0", changelog_md="Test", is_published=True, published_at=datetime.now(timezone.utc))
        session.add(release)
        await session.flush()
        session.add(ReleaseAsset(release_id=release.id, platform="windows-x86_64", file_type="updater_bundle", r2_object_key="releases/app/2.0.0/update.zip", file_size_bytes=1, sha256_hash="a"*64))
        return release.id
    release_id = run_db(prepare)
    assert client.get("/api/v1/releases/regression/windows-x86_64/1.0.0").status_code == 204
    assert client.get("/api/v1/releases/regression/windows/x86_64/1.0.0").status_code == 204
    upload = client.post(f"/api/v1/admin/releases/{release_id}/assets/upload-url", headers=headers, params={"filename": "setup.exe", "platform": "windows-x86_64"})
    assert upload.status_code == 200, upload.text
    assert "X-Amz-Signature" in upload.json()["upload_url"]
    assert client.post(f"/api/v1/admin/releases/{release_id}/assets/upload-url", headers=headers, params={"filename": "../escape.exe", "platform": "windows-x86_64"}).status_code == 422
    async def sign_asset(session):
        asset = await session.scalar(select(ReleaseAsset).where(ReleaseAsset.release_id == release_id))
        asset.tauri_signature = "mock-build-signature"
    run_db(sign_asset)
    update = client.get("/api/v1/releases/regression/windows/x86_64/1.0.0")
    assert update.status_code == 200
    assert update.json()["signature"] == "mock-build-signature"
    assert "X-Amz-Signature" in update.json()["url"]
    publish = f"/api/v1/admin/releases/{release_id}"
    assert client.patch(publish, headers=headers, json={"is_published": False}).status_code == 200
    assert client.get("/api/v1/releases/regression/windows-x86_64/1.0.0").status_code == 204
    assert client.patch(publish, headers=headers, json={"is_published": True}).status_code == 200
    assert client.get("/api/v1/releases/regression/windows-x86_64/1.0.0").status_code == 200


def test_reminder_retry_across_day_and_expired_claim(store, monkeypatch):
    client, headers, ids = store
    from app.models import License, LicenseReminder
    from app import reminders
    async def prepare(session):
        expiry = datetime.now(timezone.utc) + timedelta(days=3.5)
        (await session.get(License, ids[3])).expires_at = expiry
        session.add(LicenseReminder(license_id=ids[3], expires_at=expiry, days_before=5,
            status="sending", attempts=1, claim_token=uuid4(), lease_until=datetime.now(timezone.utc) - timedelta(minutes=1)))
    run_db(prepare)
    send = AsyncMock(return_value=True)
    monkeypatch.setattr(reminders.email_service, "send_renewal_reminder", send)
    result = client.post("/api/v1/admin/cron/check-expiring-licenses", headers=headers).json()
    assert result["reminded_count"] == 1
    assert send.await_count == 1
    assert client.post("/api/v1/admin/cron/check-expiring-licenses", headers=headers).json()["reminded_count"] == 0


def test_reminder_exception_is_persisted_and_does_not_claim_success(store, monkeypatch):
    client, headers, ids = store
    from app.models import License, LicenseReminder
    from app import reminders
    async def prepare(session):
        (await session.get(License, ids[3])).expires_at = datetime.now(timezone.utc) + timedelta(hours=12)
    run_db(prepare)
    monkeypatch.setattr(reminders.email_service, "send_renewal_reminder", AsyncMock(side_effect=RuntimeError("mock provider failed")))
    result = client.post("/api/v1/admin/cron/check-expiring-licenses", headers=headers).json()
    assert result["failed_count"] == 1 and not result["ok"]
    async def check(session):
        record = await session.scalar(select(LicenseReminder))
        assert record.status == "failed"
        assert record.sent_at is None
        assert record.last_error == "delivery_not_confirmed"
    run_db(check)


def test_refunded_revenue_is_not_subtracted_twice(store):
    client, headers, ids = store
    add_installer(ids[5])
    order = client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(ids[1])}).json()
    assert client.post(f"/api/v1/admin/orders/{order['id']}/refund", headers=headers, json={"refund_method": "WALLET", "refund_reason": "Revenue regression"}).status_code == 200
    result = client.get("/api/v1/admin/reports/revenue", headers=headers).json()
    assert result["refunded_amount_vnd"] == 10000
    assert result["net_revenue_vnd"] == 0
    assert client.get("/api/v1/admin/dashboard", headers=headers).json()["net_revenue_vnd"] == 0
