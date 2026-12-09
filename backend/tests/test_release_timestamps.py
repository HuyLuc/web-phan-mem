import asyncio
from datetime import datetime, timezone
from uuid import UUID, uuid4

import pytest
from test_backend_regressions import store


def database(job):
    from app import db
    async def execute():
        async with db.SessionLocal() as session:
            result = await job(session)
            await session.commit()
            return result
    return asyncio.run(execute())


def asset_body(platform="windows-x86_64", kind="installer"):
    return {"platform": platform, "file_type": kind, "file_size_bytes": 123,
        "sha256_hash": "a" * 64, "r2_object_key": f"releases/regression/1.0.0/{platform}/{kind}.zip",
        "tauri_signature": "mock-build-signature" if kind == "updater_bundle" else None}


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    assert parsed.tzinfo is not None and parsed.utcoffset().total_seconds() == 0
    return parsed


def test_empty_release_listing(store):
    client, headers, ids = store
    result = client.get(f"/api/v1/admin/products/{ids[5]}/releases", headers=headers)
    assert result.status_code == 200, result.text
    assert result.json() == []


@pytest.mark.parametrize("published", [False, True])
def test_release_asset_create_list_and_publish_preserve_creation_time(store, published):
    client, headers, ids = store
    route = f"/api/v1/admin/products/{ids[5]}/releases"
    response = client.post(route, headers=headers, json={"version": "1.0.0", "is_published": published, "changelog_md": "Test"})
    assert response.status_code == 201, response.text
    release = response.json()
    timestamp(release["created_at"])
    assert release["is_published"] is published
    if published:
        timestamp(release["published_at"])
    else:
        assert release["published_at"] is None
    listing = client.get(route, headers=headers).json()
    assert listing == [{**release, "assets": []}]
    asset = client.post(f"/api/v1/admin/releases/{release['id']}/assets", headers=headers, json=asset_body())
    assert asset.status_code == 201, asset.text
    timestamp(asset.json()["created_at"])
    assert asset.json()["release_id"] == release["id"]
    listing = client.get(route, headers=headers).json()
    assert listing == [{**release, "assets": [asset.json()]}]
    download = client.get("/api/v1/products/regression/downloads/windows-x86_64", headers=headers)
    assert download.status_code == (200 if published else 404)
    updater = client.post(f"/api/v1/admin/releases/{release['id']}/assets", headers=headers, json=asset_body(kind="updater_bundle"))
    assert updater.status_code == 201
    assert client.get("/api/v1/releases/regression/windows-x86_64/0.1.0").status_code == (200 if published else 204)
    changed = client.patch(f"/api/v1/admin/releases/{release['id']}", headers=headers, json={"is_published": not published})
    assert changed.status_code == 200
    assert changed.json()["created_at"] == release["created_at"]
    assert changed.json()["is_published"] is not published
    if published:
        assert changed.json()["published_at"] is None
    else:
        timestamp(changed.json()["published_at"])


def test_timestamp_ties_have_stable_release_and_asset_order(store):
    client, headers, ids = store
    from app.models import Release, ReleaseAsset
    tie = datetime(2020, 1, 1, tzinfo=timezone.utc)
    async def seed(session):
        session.add_all([
            Release(id=UUID(int=101), product_id=ids[5], version="1.0.0", changelog_md="", is_published=True, published_at=tie, created_at=tie),
            Release(id=UUID(int=102), product_id=ids[5], version="2.0.0", changelog_md="", is_published=True, published_at=tie, created_at=tie),
            Release(id=UUID(int=100), product_id=ids[5], version="3.0.0", changelog_md="", is_published=False, created_at=datetime(2021, 1, 1, tzinfo=timezone.utc)),
        ])
        await session.flush()
        for aid, rid, platform in [(200, 101, "windows-x86_64"), (201, 102, "windows-x86_64"), (202, 102, "darwin-aarch64")]:
            session.add(ReleaseAsset(id=UUID(int=aid), release_id=UUID(int=rid), created_at=tie,
                **asset_body(platform)))
    database(seed)
    route = f"/api/v1/admin/products/{ids[5]}/releases"
    first = client.get(route, headers=headers)
    assert first.status_code == 200
    records = first.json()
    assert [r["id"] for r in records] == [str(UUID(int=i)) for i in (100, 102, 101)]
    assert [a["id"] for a in records[1]["assets"]] == [str(UUID(int=i)) for i in (202, 201)]
    assert client.get(route, headers=headers).json() == records
    download = client.get("/api/v1/products/regression/downloads/windows-x86_64", headers=headers)
    assert download.status_code == 200 and download.json()["version"] == "2.0.0"
    detail = client.get("/api/v1/products/regression").json()
    assert [r["version"] for r in detail["releases"]] == ["2.0.0", "1.0.0"]


def test_duplicate_release_asset_return_conflict_and_preserve_original(store):
    client, headers, ids = store
    route = f"/api/v1/admin/products/{ids[5]}/releases"
    body = {"version": "1.0.0", "is_published": False}
    release = client.post(route, headers=headers, json=body).json()
    assert client.post(route, headers=headers, json=body).status_code == 409
    asset_route = f"/api/v1/admin/releases/{release['id']}/assets"
    asset = client.post(asset_route, headers=headers, json=asset_body()).json()
    assert client.post(asset_route, headers=headers, json=asset_body()).status_code == 409
    assert client.get(route, headers=headers).json() == [{**release, "assets": [asset]}]


def test_release_admin_routes_require_admin(store):
    client, headers, ids = store
    route = f"/api/v1/admin/products/{ids[5]}/releases"
    release = client.post(route, headers=headers, json={"version": "1.0.0", "is_published": False}).json()
    routes = [
        ("GET", route, None), ("POST", route, {"version": "2.0.0"}),
        ("POST", f"/api/v1/admin/releases/{release['id']}/assets", asset_body()),
        ("PATCH", f"/api/v1/admin/releases/{release['id']}", {"is_published": True}),
    ]
    for method, path, body in routes:
        assert client.request(method, path, json=body).status_code == 401
    from app.models import User
    async def demote(session):
        (await session.get(User, ids[0])).role = "customer"
    database(demote)
    for method, path, body in routes:
        assert client.request(method, path, json=body, headers=headers).status_code == 403


def test_release_asset_missing_parent_is_not_found(store):
    client, headers, _ = store
    assert client.post(f"/api/v1/admin/products/{uuid4()}/releases", headers=headers, json={"version": "1.0.0"}).status_code == 404
    assert client.post(f"/api/v1/admin/releases/{uuid4()}/assets", headers=headers, json=asset_body()).status_code == 404


def test_legacy_published_release_without_date_has_valid_updater_date(store):
    client, headers, ids = store
    from app.models import Release, ReleaseAsset
    inferred = datetime(2020, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    async def seed(session):
        release = Release(product_id=ids[5], version="1.0.0", changelog_md="Legacy", is_published=True, published_at=None, created_at=inferred)
        session.add(release)
        await session.flush()
        session.add(ReleaseAsset(release_id=release.id, **asset_body(kind="updater_bundle")))
    database(seed)
    response = client.get("/api/v1/releases/regression/windows-x86_64/0.1.0")
    assert response.status_code == 200
    assert timestamp(response.json()["pub_date"]) == inferred
    listing = client.get(f"/api/v1/admin/products/{ids[5]}/releases", headers=headers).json()
    assert listing[0]["is_published"] is True
    assert listing[0]["published_at"] is None
