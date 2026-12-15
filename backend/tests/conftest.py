"""Collection must never inherit live provider credentials or database targets."""
import os
import tempfile
import httpx
import pytest

os.environ.update({
    "DATABASE_URL": "sqlite+aiosqlite:///:memory:",
    "APP_ENV": "development",
    "JWT_SECRET_KEY": "isolated-pytest-signing-key-32-characters",
    "TURNSTILE_SECRET_KEY": "",
    "EMAIL_PROVIDER": "memory",
    "EMAIL_FROM": "test@example.invalid",
    "RESEND_API_KEY": "",
    "BREVO_API_KEY": "",
    "SMTP_HOST": "",
    "SMTP_PASSWORD": "",
    "TELEGRAM_BOT_TOKEN": "",
    "TELEGRAM_CHAT_ID": "",
    "BANK_WEBHOOK_SECRET": "",
    "PAYMENT_PROVIDER": "bank",
    "PAYOS_CLIENT_ID": "",
    "PAYOS_API_KEY": "",
    "PAYOS_CHECKSUM_KEY": "",
    "ED25519_PRIVATE_KEY_HEX": "",
    "R2_ENDPOINT_URL": "https://r2.example.invalid",
    "R2_ACCOUNT_ID": "pytest-account",
    "R2_ACCESS_KEY_ID": "pytest-access-key",
    "R2_SECRET_ACCESS_KEY": "pytest-secret-key",
    "R2_BUCKET_NAME": "pytest-bucket",
    "R2_REGION": "auto",
    "LOG_DIR": os.path.join(tempfile.gettempdir(), "storefront-pytest-logs"),
})


@pytest.fixture(autouse=True)
def block_live_delivery(monkeypatch):
    """Even legacy Telegram tests cannot accidentally contact a real provider."""
    original_send = httpx.AsyncClient.send
    async def offline_send(client, request, **kwargs):
        if not isinstance(client._transport, (httpx.MockTransport, httpx.ASGITransport)):
            raise RuntimeError("Live HTTP provider requests are disabled in pytest.")
        return await original_send(client, request, **kwargs)
    monkeypatch.setattr(httpx.AsyncClient, "send", offline_send)
    import smtplib
    def blocked_smtp(*args, **kwargs):
        raise RuntimeError("Live SMTP is disabled in pytest.")
    monkeypatch.setattr(smtplib, "SMTP", blocked_smtp)
    monkeypatch.setattr(smtplib, "SMTP_SSL", blocked_smtp)
