"""BROWSER-02: exercise real routes, DB persistence and primed settings cache."""
import asyncio

import pytest
from sqlalchemy import select
from test_backend_regressions import store


def database(job):
    from app import db
    async def execute():
        async with db.SessionLocal() as session:
            result = await job(session)
            await session.commit()
            return result
    return asyncio.run(execute())


@pytest.fixture
def settings_store(store):
    from app.models import SystemSetting
    from app.settings_service import settings_service
    values = {
        "maintenance_mode": False,
        "min_deposit_vnd": 10000,
        "renewal_remind_days": [5, 1],
        "support_email": "support@example.com",
    }
    async def seed(session):
        session.add_all([SystemSetting(key=key, value=value, description="Settings regression") for key, value in values.items()])
    database(seed)
    settings_service._expires = 0
    return store


def snapshot():
    from app.models import SystemSetting
    async def read(session):
        records = (await session.scalars(select(SystemSetting))).all()
        return {record.key: (record.value, record.updated_by, record.updated_at) for record in records}
    return database(read)


def test_admin_get_settings_returns_database_record_with_json_types(settings_store):
    client, headers, _ = settings_store
    response = client.get("/api/v1/admin/settings", headers=headers)
    assert response.status_code == 200, response.text
    result = response.json()
    assert isinstance(result, dict)
    assert result == {key: item[0] for key, item in snapshot().items()}
    assert type(result["maintenance_mode"]) is bool
    assert type(result["min_deposit_vnd"]) is int
    assert type(result["renewal_remind_days"]) is list
    assert type(result["support_email"]) is str


@pytest.mark.parametrize("key,value", [
    ("maintenance_mode", True),
    ("min_deposit_vnd", 15000),
    ("renewal_remind_days", [7, 2]),
    ("support_email", "new-support@example.com"),
])
def test_valid_setting_write_refreshes_primed_cache_and_records_actor(settings_store, key, value):
    client, headers, ids = settings_store
    primed = client.get("/api/v1/admin/settings", headers=headers)
    assert primed.status_code == 200
    before = primed.json()
    assert before[key] != value
    response = client.put(f"/api/v1/admin/settings/{key}", headers=headers, json={"value": value})
    assert response.status_code == 200, response.text
    assert response.json() == {"key": key, "value": value}
    expected = {**before, key: value}
    assert client.get("/api/v1/admin/settings", headers=headers).json() == expected
    persisted = snapshot()
    assert persisted[key][:2] == (value, ids[0])
    assert {name: item[0] for name, item in persisted.items()} == expected


@pytest.mark.parametrize("key,value", [
    ("maintenance_mode", "true"),
    ("min_deposit_vnd", True),
    ("min_deposit_vnd", 0),
    ("renewal_remind_days", [0]),
    ("support_email", 42),
    ("support_email", "not-an-email"),
    ("unknown_setting", True),
    ("qr_expire_minutes", 15),  # Allowed key, but not initialized in this fixture DB.
])
def test_invalid_setting_does_not_change_database_or_primed_cache(settings_store, key, value):
    client, headers, _ = settings_store
    primed = client.get("/api/v1/admin/settings", headers=headers)
    assert primed.status_code == 200
    before_cache, before_db = primed.json(), snapshot()
    response = client.put(f"/api/v1/admin/settings/{key}", headers=headers, json={"value": value})
    assert response.status_code == 400, response.text
    assert snapshot() == before_db
    assert client.get("/api/v1/admin/settings", headers=headers).json() == before_cache


def test_settings_require_admin_for_reads_and_writes(settings_store):
    client, headers, ids = settings_store
    before = snapshot()
    assert client.get("/api/v1/admin/settings").status_code == 401
    assert client.put("/api/v1/admin/settings/maintenance_mode", json={"value": True}).status_code == 401
    from app.models import User
    async def demote(session):
        (await session.get(User, ids[0])).role = "customer"
    database(demote)
    assert client.get("/api/v1/admin/settings", headers=headers).status_code == 403
    assert client.put("/api/v1/admin/settings/maintenance_mode", headers=headers, json={"value": True}).status_code == 403
    assert snapshot() == before
