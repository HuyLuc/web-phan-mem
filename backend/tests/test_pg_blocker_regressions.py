"""Local regression guards for PG append-only and bank idempotency semantics.

No PostgreSQL target/container is touched: QA owns the real-PG verification.
"""
from installer_fixture import add_installer
import asyncio
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, MagicMock
from uuid import UUID

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from test_backend_regressions import store


def database(job):
    from app import db
    async def execute():
        async with db.SessionLocal() as session:
            result = await job(session)
            await session.commit()
            return result
    return asyncio.run(execute())


@pytest.mark.parametrize("kind", ["NEW", "RENEWAL", "UPGRADE"])
@pytest.mark.parametrize("affiliate", [False, True])
def test_checkout_inserts_complete_ledger_under_immutable_trigger(store, kind, affiliate):
    client, headers, ids = store
    from app import db
    from app.models import License, Order, ProductPlan, SystemSetting, User, Wallet, WalletTransaction
    from app.settings_service import settings_service
    async def prepare(session):
        await session.execute(text("CREATE TRIGGER ledger_no_update BEFORE UPDATE ON wallet_transactions BEGIN SELECT RAISE(ABORT, 'Wallet transactions are immutable'); END"))
        await session.execute(text("CREATE TRIGGER ledger_no_delete BEFORE DELETE ON wallet_transactions BEGIN SELECT RAISE(ABORT, 'Wallet transactions are immutable'); END"))
        # Observe initial INSERT, so a later fix-up cannot satisfy the assertion.
        await session.execute(text("CREATE TABLE observed_ledger_insert (reference_id TEXT, order_exists INTEGER)"))
        await session.execute(text("CREATE TRIGGER observe_ledger_insert AFTER INSERT ON wallet_transactions BEGIN INSERT INTO observed_ledger_insert SELECT NEW.reference_id, EXISTS(SELECT 1 FROM orders WHERE id = NEW.reference_id); END"))
        plan_id = ids[1]
        if kind == "UPGRADE":
            plan = ProductPlan(product_id=ids[5], code="yearly", name="Yearly", price_vnd=20000, duration_days=365, max_devices=2, is_active=True)
            session.add(plan)
            await session.flush()
            plan_id = plan.id
        if affiliate:
            referrer = User(email="referrer@example.com", full_name="Referrer", role="customer", is_active=True)
            session.add(referrer)
            await session.flush()
            session.add(Wallet(user_id=referrer.id, balance_vnd=0))
            (await session.get(User, ids[0])).referred_by_id = referrer.id
            session.add_all([SystemSetting(key="affiliate_enabled", value=True, description="Test"), SystemSetting(key="affiliate_commission_percent", value=10, description="Test")])
        return plan_id
    plan_id = database(prepare)
    settings_service._expires = 0
    body = {"plan_id": str(plan_id), "order_type": kind}
    if kind != "NEW":
        body["target_license_id"] = str(ids[3])
    add_installer(ids[5])
    response = client.post("/api/v1/orders/checkout", headers=headers, json=body)
    assert response.status_code == 201, response.text
    result = response.json()
    order_id = UUID(result["id"])
    async def verify(session):
        order = await session.get(Order, order_id)
        assert order.order_type == kind
        entries = (await session.scalars(select(WalletTransaction))).all()
        assert len(entries) == (2 if affiliate else 1)
        assert all(entry.reference_id == order_id for entry in entries)
        observations = (await session.execute(text("SELECT reference_id, order_exists FROM observed_ledger_insert"))).all()
        assert len(observations) == len(entries)
        assert all(reference is not None and exists == 1 for reference, exists in observations)
        wallet = await session.get(Wallet, ids[0])
        assert wallet.balance_vnd == 100000 - result["amount_vnd"]
        license_item = await session.get(License, order.target_license_id)
        assert license_item.plan_id == plan_id
        # The trigger remains active after successful checkout.
        with pytest.raises(IntegrityError, match="immutable"):
            async with session.begin_nested():
                await session.execute(text("UPDATE wallet_transactions SET admin_note = 'mutated'"))
    database(verify)


def test_pg_reference_lock_is_transaction_scoped_and_stable():
    from app.payment_lock import lock_bank_reference
    session = MagicMock()
    session.get_bind.return_value.dialect.name = "postgresql"
    session.execute = AsyncMock()
    asyncio.run(lock_bank_reference(session, "bank-123"))
    first = session.execute.call_args.args[0]
    asyncio.run(lock_bank_reference(session, "bank-123"))
    second = session.execute.call_args.args[0]
    assert "pg_advisory_xact_lock" in str(first)
    assert first.compile().params == second.compile().params
    asyncio.run(lock_bank_reference(session, "bank-456"))
    assert first.compile().params != session.execute.call_args.args[0].compile().params
    session.get_bind.return_value.dialect.name = "sqlite"
    session.execute.reset_mock()
    asyncio.run(lock_bank_reference(session, "bank-123"))
    session.execute.assert_not_awaited()


@pytest.mark.parametrize("mode", ["matched", "reused", "promo"])
def test_duplicate_webhooks_racing_after_initial_check_roll_back_loser(store, monkeypatch, mode):
    client, headers, ids = store
    from app.models import DepositOrder, SystemSetting, Wallet, WalletTransaction, WebhookLog
    from app.settings_service import settings_service
    if mode == "promo":
        async def configure_promo(session):
            session.add_all([
                SystemSetting(key="deposit_promo_enabled", value=True, description="Test"),
                SystemSetting(key="deposit_promo_percent", value=10, description="Test"),
                SystemSetting(key="deposit_promo_min_vnd", value=50000, description="Test"),
            ])
        database(configure_promo)
        settings_service._expires = 0
    deposit = client.post("/api/v1/wallet/deposits", headers=headers, json={"amount_vnd": 50000}).json()
    payload = {"id": "bank-racing-credit", "amount": 50000, "content": deposit["deposit_code"]}
    if mode == "reused":
        initial = client.post("/api/v1/webhooks/bank", headers={"X-Webhook-Secret": "regression-webhook-secret"}, json={**payload, "id": "bank-original-credit"})
        assert initial.json()["status"] == "success"
    initial_checks = 0
    barrier = asyncio.Event()
    original_scalar = AsyncSession.scalar
    original_rollback = AsyncSession.rollback
    rollbacks = []
    async def track_rollback(session):
        rollbacks.append(True)
        return await original_rollback(session)
    async def synchronize_first_check(session, statement, *args, **kwargs):
        nonlocal initial_checks
        result = await original_scalar(session, statement, *args, **kwargs)
        if "SELECT wallet_transactions.id" in str(statement) and not session.info.get("bank_check_synchronized"):
            session.info["bank_check_synchronized"] = True
            initial_checks += 1
            if initial_checks == 2:
                barrier.set()
            await asyncio.wait_for(barrier.wait(), timeout=10)
        return result
    monkeypatch.setattr(AsyncSession, "scalar", synchronize_first_check)
    monkeypatch.setattr(AsyncSession, "rollback", track_rollback)
    def submit(_):
        return client.post("/api/v1/webhooks/bank", headers={"X-Webhook-Secret": "regression-webhook-secret"}, json=payload)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(submit, range(2)))
    assert all(result.status_code == 200 for result in results), [result.text for result in results]
    assert sorted(result.json()["status"] for result in results) == ["duplicate", "reused_qr" if mode == "reused" else "success"]
    assert len(rollbacks) == 1
    monkeypatch.setattr(AsyncSession, "scalar", original_scalar)
    async def verify(session):
        wallet = await session.get(Wallet, ids[0])
        assert wallet.balance_vnd == {"matched": 150000, "reused": 200000, "promo": 155000}[mode]
        entries = (await session.scalars(select(WalletTransaction).where(WalletTransaction.external_tx_ref == payload["id"]))).all()
        assert len(entries) == 1
        before = 150000 if mode == "reused" else 100000
        assert entries[0].balance_before_vnd == before and entries[0].balance_after_vnd == before + 50000
        bonuses = (await session.scalars(select(WalletTransaction).where(WalletTransaction.tx_type == "BONUS"))).all()
        assert len(bonuses) == (1 if mode == "promo" else 0)
        order = await session.get(DepositOrder, UUID(deposit["id"]))
        assert order.actual_amount_vnd == 50000 and order.status == "PAID"
        logs = (await session.scalars(select(WebhookLog).where(WebhookLog.external_tx_ref == payload["id"]))).all()
        assert sorted(log.match_status for log in logs) == ["DUPLICATE", "REUSED_QR" if mode == "reused" else "MATCHED"]
    database(verify)


def test_unmatched_replay_remains_available_for_manual_assignment(store):
    client, headers, ids = store
    payload = {"id": "bank-unmatched-replay", "amount": 50000, "content": "Missing deposit code"}
    bank_headers = {"X-Webhook-Secret": "regression-webhook-secret"}
    assert client.post("/api/v1/webhooks/bank", headers=bank_headers, json=payload).json()["status"] == "unmatched"
    assert client.post("/api/v1/webhooks/bank", headers=bank_headers, json=payload).json()["status"] == "duplicate"
    logs = client.get("/api/v1/admin/webhooks?match_status=UNMATCHED", headers=headers).json()
    log = next(item for item in logs if item["external_tx_ref"] == payload["id"])
    assigned = client.post(f"/api/v1/admin/webhooks/{log['id']}/manual-credit", headers=headers,
        json={"user_email": "regression@example.com", "amount_vnd": 50000, "admin_note": "Verified bank receipt"})
    assert assigned.status_code == 200
    assert client.post("/api/v1/webhooks/bank", headers=bank_headers, json=payload).json()["status"] == "duplicate"
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 150000
