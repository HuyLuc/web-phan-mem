import pytest
from pydantic import ValidationError

from app.config import Settings


def test_production_can_start_without_optional_storage(monkeypatch):
    monkeypatch.setenv("R2_ENDPOINT_URL", "")
    settings = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret_key="production-regression-test-key-32-characters",
        turnstile_secret_key="test-secret-not-for-deployment",
    )
    assert settings.r2_endpoint_url is None


def test_storage_endpoint_still_validates_configured_urls(monkeypatch):
    monkeypatch.setenv("R2_ENDPOINT_URL", "https://storage.example.invalid")
    assert Settings(_env_file=None).r2_endpoint_url.host == "storage.example.invalid"
    monkeypatch.setenv("R2_ENDPOINT_URL", "not-a-url")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
