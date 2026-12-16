from installer_fixture import add_installer
from test_backend_regressions import store


def test_unavailable_installer_prevents_debit(store):
    client, headers, ids = store
    add_installer(ids[5], published=False)
    add_installer(ids[5], version="0.2.0", kind="updater_bundle")
    add_installer(ids[5], version="0.3.0", size=0)
    for kind in ("NEW", "RENEWAL"):
        request = {"plan_id": str(ids[1]), "order_type": kind, "target_license_id": str(ids[3])}
        response = client.post("/api/v1/orders/checkout", headers=headers, json=request)
        assert response.status_code == 409, response.text
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000
    assert client.get("/api/v1/products/regression").json()["installers"] == []


def test_public_metadata_matches_real_download_and_unpublish(store):
    client, headers, ids = store
    release = add_installer(ids[5], platform="darwin-aarch64")
    url = "/api/v1/products/regression"
    expected = [{"platform": "darwin-aarch64", "version": "0.1.0", "file_size_bytes": 123}]
    assert client.get(url).json()["installers"] == expected
    assert client.get(f"/api/v1/admin/products/{ids[5]}/installers", headers=headers).json() == expected
    assert client.get(url + "/downloads/darwin-aarch64").status_code == 401
    assert client.get(url + "/downloads/darwin-aarch64", headers=headers).json()["version"] == "0.1.0"
    assert client.patch(f"/api/v1/admin/releases/{release}", headers=headers, json={"is_published": False}).is_success
    assert client.get(url).json()["installers"] == []
    assert client.post("/api/v1/orders/checkout", headers=headers, json={"plan_id": str(ids[1])}).status_code == 409
