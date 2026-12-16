import asyncio
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import select

from installer_fixture import add_installer
from test_backend_regressions import store
from test_payos_payments import gateway, signed, run_reconcile

shop = "/api/v1/shop/"
admin = "/api/v1/admin/offers"
buy = shop + "purchases"


def setup_offer(store, kind="sale", **fields):
    c, h, ids = store
    now = datetime.now(timezone.utc)
    body = dict(title="Tháng mới", kind=kind, plan_id=str(ids[1]),
                starts_at=(now - timedelta(minutes=1)).isoformat(),
                ends_at=(now + timedelta(hours=1)).isoformat())
    if kind == "trial":
        body.update(days=7)
    else:
        body.update(percent=20)
    if kind == "combo":
        body.update(second_id=str(ids[2]))
    body.update(fields)
    resp = c.post(admin, headers=h, json=body)
    assert resp.status_code == 201, resp.text
    key = resp.json()["id"]
    assert not next(x for x in c.get(admin, headers=h).json()["offers"] if x["id"] == key)["enabled"]
    assert c.patch(admin + "/" + key, json={"enabled": True}, headers=h).is_success
    return key


def seed_both(ids):
    from app import db
    from app.models import ProductPlan

    async def other():
        async with db.SessionLocal() as session:
            return (await session.get(ProductPlan, ids[2])).product_id
    add_installer(ids[5])
    add_installer(asyncio.run(other()))


def test_favorite_and_trial_access(store):
    c, h, ids = store
    seed_both(ids)
    url = shop + "favorites/" + str(ids[5])
    assert c.put(url).status_code == 401
    for _ in range(2):
        assert c.put(url, headers=h).is_success
    assert len(c.get(shop + "favorites", headers=h).json()) == 1
    key = setup_offer(store, "trial")
    login = c.post("/api/v1/auth/register", json=dict(email="trial@example.com", full_name="Trial",
                                                     password="Customer1234!"))
    member = {"Authorization": "Bearer " + login.json()["access_token"]}
    assert c.get(admin, headers=member).status_code == 403
    assert not c.get(shop + "favorites", headers=member).json()
    assert c.delete(url, headers=h).is_success
    assert not c.get(shop + "favorites", headers=h).json()
    assert c.post(shop + "trials/" + key, headers=h).status_code == 409
    assert c.post(shop + "trials/" + key, headers=member).is_success
    assert c.post(shop + "trials/" + key, headers=member).status_code == 409
    lic, = c.get("/api/v1/licenses/my-licenses", headers=member).json()
    assert lic["is_trial"] and lic["expires_at"] and lic["max_devices"] == 1
    assert not c.get("/api/v1/orders/my-orders", headers=member).json()
    for action in ["RENEWAL", "UPGRADE"]:
        assert c.post("/api/v1/orders/checkout", headers=member, json=dict(
            order_type=action, plan_id=str(ids[1]), target_license_id=lic["id"])).status_code == 409


def test_time_windows_coupon_exclusion_and_replay(store):
    c, h, ids = store
    add_installer(ids[5])
    now = datetime.now(timezone.utc)
    future = setup_offer(store, starts_at=(now + timedelta(minutes=30)).isoformat())
    key = setup_offer(store)
    public = c.get(shop + "offers/" + str(ids[5])).json()["offers"]
    assert [x["id"] for x in public] == [key]
    body = dict(method="wallet", key=str(uuid4()), plan_id=str(ids[1]), offer_id=key, total=8000)
    for change in [dict(offer_id=future), dict(total=1), dict(coupon_code="STACK")]:
        assert c.post(buy, headers=h, json=body | change).status_code == 409
    for _ in range(2):
        assert c.post(buy, headers=h, json=body).json()["status"] == "completed"
    assert c.get("/api/v1/wallet", headers=h).json()["balance_vnd"] == 92000
    assert c.post(buy, headers=h, json=body | dict(total=50)).status_code == 409
    assert c.patch(admin + "/" + key, json={"enabled": False}, headers=h).is_success
    assert c.post(buy, headers=h, json=body | dict(key=str(uuid4()))).status_code == 409


def test_combo_is_atomic(store):
    c, h, ids = store
    seed_both(ids)
    key = setup_offer(store, "combo")
    body = dict(method="wallet", key=str(uuid4()), plan_id=str(ids[1]), offer_id=key, total=8080)
    from app import db
    from app.models import Wallet

    async def balance(value):
        async with db.SessionLocal() as session:
            wallet = await session.scalar(select(Wallet).where(Wallet.user_id == ids[0]))
            wallet.balance_vnd = value
            await session.commit()
    asyncio.run(balance(8000))
    assert c.post(buy, headers=h, json=body).status_code == 402
    assert not c.get("/api/v1/orders/my-orders", headers=h).json()
    assert c.get("/api/v1/wallet", headers=h).json()["balance_vnd"] == 8000
    asyncio.run(balance(8080))
    result = c.post(buy, headers=h, json=body)
    assert len(result.json()["orders"]) == 2
    assert c.get("/api/v1/wallet", headers=h).json()["balance_vnd"] == 0
    assert len(c.get("/api/v1/licenses/my-licenses", headers=h).json()) == 3


@pytest.mark.parametrize("disable,missed", [(False, False), (True, False), (False, True)])
def test_direct_qr_requires_verified_payment_and_honors_quote(gateway, disable, missed):
    (c, h, ids), state = gateway
    seed_both(ids)
    offer = setup_offer((c, h, ids), "combo")
    key = state["purchase"] = str(uuid4())
    body = dict(method="qr", key=key, plan_id=str(ids[1]), offer_id=offer, total=8080)
    for _ in range(2):
        result = c.post(buy, headers=h, json=body)
        assert result.json()["qr_url"].startswith("data:image/png")
    url = buy + "/" + key
    assert c.get(url).status_code == 401
    assert c.get(url + "?status=PAID", headers=h).json()["status"] == "pending"
    assert not c.get("/api/v1/orders/my-orders", headers=h).json()
    event = state["event"] = dict(orderCode=state["created"]["orderCode"], amount=8080, description="Test",
        accountNumber="0123456789", reference="QR-ONE", transactionDateTime="2026-12-16 10:00:00",
        currency="VND", paymentLinkId="test-payment-link", code="00", desc="success")
    callback = signed(event) | {"success": True}
    if disable:
        assert c.patch(admin + "/" + offer, headers=h, json={"enabled": False}).is_success
    state["unconfirmed"] = True
    assert c.post("/api/v1/webhooks/payos", json=callback).status_code == 503
    state["unconfirmed"] = False
    if missed:
        assert run_reconcile()["credited"] == 1
        assert run_reconcile()["credited"] == 0
    for _ in range(2):
        assert c.post("/api/v1/webhooks/payos", json=callback).is_success
    receipt = c.get(url, headers=h).json()
    assert receipt["status"] == ("credited" if disable else "completed")
    assert len(receipt["orders"]) == (0 if disable else 2)
    assert c.get("/api/v1/wallet", headers=h).json()["balance_vnd"] == (108080 if disable else 100000)
