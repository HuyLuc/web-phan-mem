import asyncio
import json
from datetime import datetime, timezone
from unittest.mock import MagicMock
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi import HTTPException


@pytest.mark.parametrize("provider,identifier", [("resend", "id"), ("brevo", "messageId")])
@pytest.mark.parametrize("status", [201, 401, 429, 500])
def test_email_http_adapters(monkeypatch, provider, identifier, status):
    from app.config import get_settings
    from app import email_service as module
    settings = get_settings()
    monkeypatch.setattr(settings, "email_provider", provider)
    monkeypatch.setattr(settings, "resend_api_key", "unit-test-key")
    monkeypatch.setattr(settings, "brevo_api_key", "unit-test-key")
    monkeypatch.setattr(settings, "email_logo_url", "https://images.example.invalid/novix.png")
    requests = []
    def handler(request):
        requests.append(request)
        return httpx.Response(status, json={identifier: "accepted"})
    original = httpx.AsyncClient
    monkeypatch.setattr(module.httpx, "AsyncClient", lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs))
    service = module.EmailService()
    result = asyncio.run(service.send_email("customer@example.invalid", "Đặt lại mật khẩu NOVIX", "<p>Xin chào bạn, đây là thư kiểm tra tiếng Việt.</p>", idempotency_key="unit-reminder"))
    assert result is (status == 201)
    assert len(requests) == 1
    assert requests[0].url.host == ("api.resend.com" if provider == "resend" else "api.brevo.com")
    delivered = json.loads(requests[0].content.decode('utf-8'))
    assert delivered['subject'] == 'Đặt lại mật khẩu NOVIX'
    html = delivered['html' if provider == 'resend' else 'htmlContent']
    text = delivered['text' if provider == 'resend' else 'textContent']
    assert 'Xin chào bạn, đây là thư kiểm tra tiếng Việt.' in html
    assert 'Xin chào bạn, đây là thư kiểm tra tiếng Việt.' in text
    assert '<meta charset="utf-8">' in html
    assert 'THÔNG BÁO TỪ NOVIX' in html
    assert 'src="https://images.example.invalid/novix.png"' in html
    if provider == 'brevo':
        assert 'attachment' not in delivered
    if provider == "resend":
        assert requests[0].headers["idempotency-key"] == "unit-reminder"
    else:
        assert requests[0].headers['api-key'] == 'unit-test-key'
        payload = json.loads(requests[0].content)
        assert payload['sender']['email'] == settings.email_from
        assert payload['to'] == [{'email':'customer@example.invalid'}]
        assert payload['headers']['IdempotencyKey'] == 'unit-reminder'
    assert service.sent_emails == []


def test_email_timeout_and_missing_configuration(monkeypatch):
    from app import email_service as module
    from app.config import get_settings
    settings = get_settings()
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", "unit-test-key")
    def timeout(request):
        raise httpx.ReadTimeout("provider timed out", request=request)
    original = httpx.AsyncClient
    monkeypatch.setattr(module.httpx, "AsyncClient", lambda **kwargs: original(transport=httpx.MockTransport(timeout), **kwargs))
    service = module.EmailService()
    assert asyncio.run(service.send_email("customer@example.invalid", "Test", "Body")) is False
    monkeypatch.setattr(settings, "resend_api_key", None)
    assert asyncio.run(service.send_email("customer@example.invalid", "Test", "Body")) is False


def test_brevo_readiness_requires_sender_and_api_key(monkeypatch):
    from app.config import get_settings
    from app.email_service import EmailService
    settings = get_settings()
    service = EmailService()
    monkeypatch.setattr(settings,'email_provider','brevo')
    monkeypatch.setattr(settings,'email_from',None)
    monkeypatch.setattr(settings,'brevo_api_key',None)
    assert service.is_configured() is False
    monkeypatch.setattr(settings,'email_from','sender@example.com')
    assert service.is_configured() is False
    monkeypatch.setattr(settings,'brevo_api_key','unit-test-key')
    assert service.is_configured() is True


@pytest.mark.parametrize("security", ["ssl", "starttls"])
def test_smtp_tls_and_error(monkeypatch, security):
    from app import email_service as module
    from app.config import get_settings
    settings = get_settings()
    for key, value in {"email_provider": "smtp", "smtp_host": "smtp.example.invalid", "smtp_security": security, "smtp_username": "unit", "smtp_password": "unit-password"}.items():
        monkeypatch.setattr(settings, key, value)
    factory = MagicMock()
    smtp = factory.return_value.__enter__.return_value
    smtp.send_message.return_value = {}
    monkeypatch.setattr(module.smtplib, "SMTP_SSL" if security == "ssl" else "SMTP", factory)
    service = module.EmailService()
    assert asyncio.run(service.send_email("customer@example.invalid", "Test", "<p>Body</p>")) is True
    smtp.login.assert_called_once_with("unit", "unit-password")
    assert smtp.starttls.called is (security == "starttls")
    smtp.send_message.side_effect = module.smtplib.SMTPException("failure")
    assert asyncio.run(service.send_email("customer@example.invalid", "Test", "Body")) is False


def test_disabled_and_memory_never_report_real_delivery(monkeypatch):
    from app.config import get_settings
    from app.email_service import EmailService
    settings = get_settings()
    service = EmailService()
    monkeypatch.setattr(settings, "email_provider", "disabled")
    assert asyncio.run(service.send_email("customer@example.invalid", "Test", "Body")) is False
    monkeypatch.setattr(settings, "email_provider", "memory")
    monkeypatch.setattr(settings, "app_env", "production")
    assert asyncio.run(service.send_email("customer@example.invalid", "Test", "Body")) is False
    assert service.sent_emails == []
    monkeypatch.setattr(settings, "app_env", "test")
    assert asyncio.run(service.send_license_delivery("customer@example.invalid", "<script>alert(1)</script>", "<b>Plan</b>", "KEY", 1, None)) is True
    assert "<script>" not in service.sent_emails[0]["body_html"]


def test_r2_real_offline_sigv4_and_expiry():
    from app.storage import presign
    get_url = presign("releases/app/1.0.0/windows-x86_64/setup.exe")
    put_url = presign("releases/app/1.0.0/windows-x86_64/setup.exe", upload=True)
    get_params, put_params = (parse_qs(urlparse(url).query) for url in (get_url, put_url))
    assert get_params["X-Amz-Algorithm"] == ["AWS4-HMAC-SHA256"]
    assert get_params["X-Amz-Expires"] == ["600"]
    assert put_params["X-Amz-Expires"] == ["3600"]
    assert get_params["X-Amz-Signature"] != put_params["X-Amz-Signature"]


@pytest.mark.parametrize("key", ["../secret", "/absolute", "releases/../bad", "releases\\bad", "releases//bad"])
def test_storage_rejects_path_traversal(key):
    from app.storage import presign
    with pytest.raises(HTTPException) as error:
        presign(key)
    assert error.value.status_code == 422


def test_r2_missing_configuration_is_unavailable(monkeypatch):
    from app.config import get_settings
    from app.storage import presign
    monkeypatch.setattr(get_settings(), "r2_bucket_name", None)
    with pytest.raises(HTTPException) as error:
        presign("releases/app/setup.exe")
    assert error.value.status_code == 503
