import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from test_backend_regressions import store

ENDPOINT = '/api/v1/telemetry/client-error'
PAYLOAD = {'source': 'web_frontend', 'error_summary': 'Security regression check'}


def report_count():
    from app import db
    from app.models import ClientErrorReport
    async def count():
        async with db.SessionLocal() as session:
            return await session.scalar(select(func.count(ClientErrorReport.id)))
    return asyncio.run(count())


def test_telemetry_quota_persists_across_clients_and_ignores_spoofed_headers(store, monkeypatch):
    from app.telegram_service import telegram_service
    client, _, _ = store
    alert = AsyncMock(return_value=True)
    monkeypatch.setattr(telegram_service, 'alert_client_error', alert)
    for _ in range(5):
        assert client.post(ENDPOINT, json=PAYLOAD).status_code == 201
    with TestClient(client.app) as another_worker:
        response = another_worker.post(ENDPOINT, json=PAYLOAD, headers={'X-Forwarded-For': '192.0.2.5'})
    assert response.status_code == 429
    assert int(response.headers['Retry-After']) > 0
    assert report_count() == 5
    assert alert.await_count == 5


def test_telemetry_window_recovers_but_daily_quota_remains(store, monkeypatch):
    from app import telemetry_limits
    client, _, _ = store
    now = [1700000040]
    monkeypatch.setattr(telemetry_limits.time, 'time', lambda: now[0])
    for window in range(4):
        for _ in range(5):
            assert client.post(ENDPOINT, json=PAYLOAD).status_code == 201
        assert client.post(ENDPOINT, json=PAYLOAD).status_code == 429
        now[0] += 60
    assert client.post(ENDPOINT, json=PAYLOAD).status_code == 429
    assert report_count() == 20
    now[0] += 86400 * 3
    assert client.post(ENDPOINT, json=PAYLOAD).status_code == 201
    from app.models import ApiRateBucket
    from app import db
    async def expired():
        async with db.SessionLocal() as session:
            return await session.scalar(select(func.count()).select_from(ApiRateBucket).where(ApiRateBucket.expires_at <= now[0]))
    assert asyncio.run(expired()) == 0


def test_telemetry_global_limit_covers_different_ips(store, monkeypatch):
    from app import telemetry_limits
    monkeypatch.setattr(telemetry_limits, 'GLOBAL_LIMITS', ((60, 3),))
    client, _, _ = store
    for i in range(4):
        with TestClient(client.app, client=(f'192.0.2.{i+1}', 5000)) as visitor:
            response = visitor.post(ENDPOINT, json=PAYLOAD)
            assert response.status_code == (201 if i < 3 else 429)
    assert report_count() == 3


def test_telemetry_account_quota_covers_changing_ips(store, monkeypatch):
    client, headers, _ = store
    for i in range(6):
        with TestClient(client.app, client=(f'192.0.2.{i+1}', 5000)) as visitor:
            response = visitor.post(ENDPOINT, json=PAYLOAD, headers=headers)
            assert response.status_code == (201 if i < 5 else 429)
    assert report_count() == 5


def test_telemetry_parallel_admission_is_atomic(store):
    from app import db
    from app.telemetry_limits import admit_telemetry
    async def race():
        async def attempt():
            async with db.SessionLocal() as session:
                try:
                    await admit_telemetry(session, SimpleNamespace(client=SimpleNamespace(host='192.0.2.77')))
                    await session.commit()
                    return True
                except HTTPException as error:
                    assert error.status_code == 429
                    await session.rollback()
                    return False
        return await asyncio.gather(*(attempt() for _ in range(8)))
    assert sum(asyncio.run(race())) == 5


def test_telemetry_oversized_body_and_log_do_not_store_or_alert(store, monkeypatch):
    from app.telegram_service import telegram_service
    client, _, _ = store
    alert = AsyncMock(return_value=True)
    monkeypatch.setattr(telegram_service, 'alert_client_error', alert)
    assert client.post(ENDPOINT, json={**PAYLOAD, 'log_payload': 'A' * 16001}).status_code == 422
    assert client.post(ENDPOINT, json={**PAYLOAD, 'log_payload': 'A' * 40000}).status_code == 413
    chunks = iter([b'{"error_summary":"', b'A' * 33000, b'"}'])
    assert client.post(ENDPOINT, content=chunks, headers={'Content-Type': 'application/json'}).status_code == 413
    assert report_count() == 0
    alert.assert_not_awaited()
    assert client.post(ENDPOINT, json=PAYLOAD).status_code == 201


@pytest.mark.parametrize('kind', ['client', 'server', 'webhook'])
def test_telegram_all_dynamic_text_escaped(kind, monkeypatch):
    from app.telegram_service import TelegramService
    service = TelegramService()
    capture = AsyncMock(return_value=True)
    monkeypatch.setattr(service, 'send_raw_alert', capture)
    bad = '</code><a href="https://example.invalid/">link & text</a><code>'
    if kind == 'client':
        asyncio.run(service.alert_client_error(bad, bad, bad, bad, bad))
    elif kind == 'server':
        asyncio.run(service.alert_server_error(bad, bad, bad, bad, bad))
    else:
        asyncio.run(service.alert_webhook_unmatched(bad, bad, 1, bad))
    text = capture.await_args.args[0]
    assert '<a href=' not in text
    assert '&lt;' in text and '&amp;' in text


def test_telegram_stable_dedupe_excludes_trace_id_and_cache_expires(monkeypatch):
    from app import telegram_service as module
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), 'telegram_bot_token', 'unit-test-only')
    monkeypatch.setattr(get_settings(), 'telegram_chat_id', 'unit-test')
    module._recent_alerts.clear()
    now = [1000.0]
    monkeypatch.setattr(module.time, 'monotonic', lambda: now[0])
    post = AsyncMock(return_value=httpx.Response(200))
    monkeypatch.setattr(module.httpx.AsyncClient, 'post', post)
    service = module.TelegramService()
    assert asyncio.run(service.alert_client_error('ERR-1', 'web_frontend', 'Same error'))
    assert not asyncio.run(service.alert_client_error('ERR-2', 'web_frontend', 'Same error'))
    assert post.await_count == 1
    now[0] += module.DEBOUNCE_SECONDS + 1
    assert asyncio.run(service.alert_client_error('ERR-3', 'web_frontend', 'Same error'))
    assert len(module._recent_alerts) == 1
    monkeypatch.setattr(module, 'MAX_RECENT_ALERTS', 3)
    for i in range(6):
        assert asyncio.run(service.send_raw_alert(f'Unique alert {i}'))
    assert len(module._recent_alerts) == 3
    module._recent_alerts.clear()


def test_telegram_concurrent_sends_are_bounded(monkeypatch):
    from app import telegram_service as module
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), 'telegram_bot_token', 'unit-test-only')
    monkeypatch.setattr(get_settings(), 'telegram_chat_id', 'unit-test')
    module._recent_alerts.clear()
    service = module.TelegramService()
    async def scenario():
        release = asyncio.Event()
        entered = 0
        async def post(*args, **kwargs):
            nonlocal entered
            entered += 1
            await release.wait()
            return httpx.Response(200)
        monkeypatch.setattr(module.httpx.AsyncClient, 'post', post)
        tasks = [asyncio.create_task(service.send_raw_alert(f'Concurrent {i}')) for i in range(10)]
        await asyncio.sleep(0)
        assert entered == module.MAX_INFLIGHT_ALERTS
        release.set()
        result = await asyncio.gather(*tasks)
        assert sum(result) == module.MAX_INFLIGHT_ALERTS
        assert service._inflight == 0
    asyncio.run(scenario())
    module._recent_alerts.clear()


def test_telegram_failure_does_not_log_secrets_and_releases_capacity(monkeypatch):
    from app import telegram_service as module
    from app.config import get_settings
    from loguru import logger
    monkeypatch.setattr(get_settings(), 'telegram_bot_token', 'unit-test-only')
    monkeypatch.setattr(get_settings(), 'telegram_chat_id', 'unit-test')
    module._recent_alerts.clear()
    service = module.TelegramService()
    secret = 'SENSITIVE-EXCEPTION-CONTENT'
    post = AsyncMock(side_effect=RuntimeError(secret))
    monkeypatch.setattr(module.httpx.AsyncClient, 'post', post)
    messages = []
    sink = logger.add(lambda message: messages.append(str(message)))
    try:
        assert not asyncio.run(service.send_raw_alert('Retry safely'))
        assert service._inflight == 0
        assert not module._recent_alerts
        assert secret not in ''.join(messages)
    finally:
        logger.remove(sink)


def test_telemetry_body_cap_applies_to_chunked_asgi_stream():
    from app.telemetry_limits import TelemetryBodyLimitMiddleware
    called, responses = [], []
    async def app(*args):
        called.append(True)
    async def run():
        messages = iter([
            {'type': 'http.request', 'body': b'A' * 17000, 'more_body': True},
            {'type': 'http.request', 'body': b'B' * 17000, 'more_body': True},
        ])
        async def receive():
            return next(messages)
        async def send(message):
            responses.append(message)
        await TelemetryBodyLimitMiddleware(app)({'type': 'http', 'method': 'POST', 'path': ENDPOINT, 'headers': []}, receive, send)
    asyncio.run(run())
    assert not called
    assert responses[0]['status'] == 413
