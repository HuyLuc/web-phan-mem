from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import HTTPException

from app.config import get_settings
from app.storage import presign


def test_local_minio_signed_url_uses_configured_region(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.setattr(settings, "r2_endpoint_url", "http://127.0.0.1:9000")
    monkeypatch.setattr(settings, "r2_region", "us-east-1")
    for upload, expiry in ((True, "3600"), (False, "600")):
        url = urlsplit(presign("releases/app/setup.exe", upload=upload))
        params = parse_qs(url.query)
        assert url.netloc == "127.0.0.1:9000"
        assert url.path == "/pytest-bucket/releases/app/setup.exe"
        assert "/us-east-1/s3/aws4_request" in params["X-Amz-Credential"][0]
        assert params["X-Amz-Expires"] == [expiry]


@pytest.mark.parametrize("environment,endpoint", [
    ("production", "http://127.0.0.1:9000"),
    ("staging", "http://localhost:9000"),
    ("development", "http://minio.example.com:9000"),
    ("development", "http://localhost.evil.example:9000"),
    ("development", "http://192.168.1.2:9000"),
])
def test_plain_http_is_restricted_to_local_development(monkeypatch, environment, endpoint):
    settings = get_settings()
    monkeypatch.setattr(settings, "app_env", environment)
    monkeypatch.setattr(settings, "r2_endpoint_url", endpoint)
    with pytest.raises(HTTPException) as error:
        presign("releases/app/setup.exe")
    assert error.value.status_code == 503
