import asyncio
from datetime import datetime, timedelta, timezone
import json
from unittest.mock import AsyncMock

from test_backend_regressions import store

root = "/api/v1/admin/"
traffic = "/api/v1/traffic"


def test_views_and_active_customers(store):
    from app.config import frontend_origins
    c, h, _ = store
    url = root + "overview"
    assert c.get(url).status_code == 401
    assert c.get(url + "?days=8", headers=h).status_code == 422
    assert c.get(url, headers=h).json()["first_view_at"] is None
    headers = {"Origin": frontend_origins()[0]}
    for extra in [{"DNT": "1"}, {"Origin": "https://example.org"}, {"user-agent": "testbot"}, {"Sec-GPC": "1"}, {}, {}]:
        assert c.post(traffic, headers={**headers, **extra}, json={"page": "home"}).status_code == 204
    assert c.post(traffic, headers=headers, json={"page": "admin"}).status_code == 422
    assert c.post(traffic, headers=headers, json={"page": "blog", "url": "/private"}).status_code == 422
    data = {"email": "customer@example.com", "password": "Testing-Day-4567", "full_name": "Customer"}
    token = c.post("/api/v1/auth/register", json=data).json()["access_token"]
    customer = {"Authorization": "Bearer " + token}
    for path in ["overview", "audit", "monitor"]:
        assert c.get(root + path, headers=customer).status_code == 403
    assert c.post(root + "subscribers/search", headers=customer, json={}).status_code == 403
    assert c.post("/api/v1/auth/refresh").is_success
    response = c.get(url + "?days=30", headers=h)
    assert "no-store" in response.headers["cache-control"]
    result = response.json()
    assert result["pages"] == {"home": 2} and result["first_view_at"]
    assert len(result["daily"]) == 30 and sum(result["daily"].values()) == 2
    assert result["active"] == result["new"] == result["customers"] == 1
    assert result["host"] is None and result["stale"]


def test_subscriber_filters_deletion_and_minimal_audit(store):
    from app import db
    from app.models import Subscriber
    c, h, _ = store
    now = datetime.now(timezone.utc)

    async def seed():
        async with db.SessionLocal() as session:
            session.add_all([Subscriber(email=f"user{i}@example.com", requested_at=now, confirmed_at=now)
                             for i in range(21)])
            session.add(Subscriber(email="other@example.com", requested_at=now - timedelta(days=2),
                                   token_hash="secret-token"))
            await session.commit()

    asyncio.run(seed())
    url = root + "subscribers/search"
    assert c.post(url, json={}).status_code == 401
    def search(**options):
        return c.post(url, json=options, headers=h).json()
    assert search(email="%")["total"] == 0
    assert search(email="USER", status="confirmed")["total"] == 21
    assert len(search(status="confirmed", offset=20)["items"]) == 1
    assert search(status="waiting")["total"] == 0
    assert search()["counts"] == {"confirmed": 21, "waiting": 0, "expired": 1}
    assert search(email="other")["counts"]["confirmed"] == 0
    row = search(status="expired")["items"][0]
    assert row["expired"] and "token_hash" not in row
    path = root + "subscribers/" + row["id"]
    assert c.delete(path).status_code == 401
    assert c.delete(path, headers=h).status_code == 200
    assert c.delete(path, headers=h).status_code == 404
    assert search(status="expired")["total"] == 0
    log = c.get(root + "audit?action=subscriber.remove", headers=h).json()
    assert len(log["items"]) == 1 and log["items"][0]["target"] == row["id"]
    assert "note" not in log["items"][0] and "other@example" not in str(log)


def test_status_freshness_and_email_privacy(store, monkeypatch):
    from app.config import get_settings
    from app.email_service import email_service
    c, h, _ = store
    settings = get_settings()
    path = settings.log_dir / "ops-status.json"
    path.write_text("broken")
    assert c.get(root + "overview", headers=h).json()["stale"]
    for minutes in [1, 10]:
        at = (datetime.now(timezone.utc) - timedelta(minutes=minutes)).isoformat()
        path.write_text(json.dumps(dict(checked_at=at, issues=[], disk_free_gib=5, ram_free_mib=600,
                                        backup_at=None, sync_at=None, reconcile_at=None, secret="hidden")))
        result = c.get(root + "overview", headers=h).json()
        assert result["stale"] == (minutes == 10)
        assert "secret" not in result["host"]
    monkeypatch.setattr(email_service, "_deliver", AsyncMock(return_value=False))
    asyncio.run(email_service.send_email("private@example.com", "hello", "test"))
    assert not c.get(root + "overview", headers=h).json()["last_mail"]["accepted"]
    assert "private" not in (settings.log_dir / "mail-status.json").read_text()


def test_console_growth_demand_monitor_and_audit(store):
    from app import db
    from app.console import VN
    from app.models import AuditLog, CommunityIdea, IdeaVote, Order, User
    c, h, ids = store
    first = datetime.now(VN).date() - timedelta(days=6)
    boundary = datetime.combine(first, datetime.min.time(), tzinfo=VN).astimezone(timezone.utc)

    async def seed():
        async with db.SessionLocal() as session:
            for i, (delta, amount, status) in enumerate([
                (-1, 200, "COMPLETED"), (0, 500, "COMPLETED"), (1, 800, "REFUNDED"),
                (-14 * 86400, 900, "COMPLETED"),
            ]):
                session.add(Order(order_code=f"REPORT-{i}", user_id=ids[0], product_id=ids[5],
                                  plan_id=ids[1], order_type="NEW", amount_vnd=amount, status=status,
                                  created_at=boundary + timedelta(seconds=delta)))
            session.add(User(email="stats@example.com", full_name="QA", role="customer", created_at=boundary))
            for status in ("public", "hidden"):
                idea = CommunityIdea(title=status, body="test", status=status)
                session.add(idea)
                await session.flush()
                session.add(IdeaVote(idea_id=idea.id, user_id=ids[0]))
            session.add(AuditLog(actor_id=ids[0], action="product.update", target_id=ids[5],
                                 note="internal", created_at=boundary))
            await session.commit()

    asyncio.run(seed())
    overview = c.get(root + "overview", headers=h).json()
    assert overview["series"]["revenue_vnd"][str(first)] == overview["revenue_vnd"] == 500
    assert overview["series"]["new"][str(first)] == overview["new"] == 1
    assert overview["previous"] == {"sales": 1, "revenue_vnd": 200, "new": 0, "views": 0}
    assert overview["demand"] == {"ideas": 1, "votes": 1, "voters": 1, "top": [{"title": "public", "votes": 1}]}
    assert not c.get(root + "audit?days=1", headers=h).json()["items"]
    assert len(c.get(root + "audit?days=7&action=product.update", headers=h).json()["items"]) == 1
    assert c.get(root + "monitor").status_code == 401
    status = c.get(root + "monitor", headers=h)
    assert "no-store" in status.headers["cache-control"]
    assert status.json()["stale"] and "series" not in status.json()
