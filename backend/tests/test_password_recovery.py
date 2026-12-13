import asyncio
import re
from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from test_backend_regressions import store


def test_recovery_is_generic_one_use_and_revokes_sessions(store):
    from app.email_service import email_service
    from app.models import PasswordReset
    from app import db
    client, _, _ = store
    email_service.sent_emails.clear()
    credentials = {'email': 'recovery@example.com', 'password': 'Original-password-123', 'full_name': 'Recovery'}
    registered = client.post('/api/v1/auth/register', json=credentials)
    assert registered.status_code == 201
    old_headers = {'Authorization': 'Bearer ' + registered.json()['access_token']}
    old_cookie = client.cookies.get('refresh')
    requested = client.post('/api/v1/auth/forgot-password', json={'email': credentials['email']})
    assert requested.status_code == 202
    assert client.post('/api/v1/auth/forgot-password', json={'email': 'unknown@example.com'}).json() == requested.json()
    assert client.post('/api/v1/auth/forgot-password', json={'email': credentials['email']}).status_code == 202
    assert len(email_service.sent_emails) == 1
    token = re.search(r'#token=([\w-]+)', email_service.sent_emails[0]['body_text'])[1]
    async def inspect():
        async with db.SessionLocal() as session:
            item = await session.scalar(select(PasswordReset))
            assert token != item.token_hash and len(item.token_hash) == 64
    asyncio.run(inspect())
    assert client.post('/api/v1/auth/reset-password', json={'token': 'bad-token' * 5, 'password': 'Replacement-password-123'}).status_code == 400
    result = client.post('/api/v1/auth/reset-password', json={'token': token, 'password': 'Replacement-password-123'})
    assert result.status_code == 200
    assert client.get('/api/v1/wallet', headers=old_headers).status_code == 401
    client.cookies.set('refresh', old_cookie, path='/api/v1/auth')
    assert client.post('/api/v1/auth/refresh').status_code == 401
    assert client.post('/api/v1/auth/reset-password', json={'token': token, 'password': 'Another-password-123'}).status_code == 400
    assert client.post('/api/v1/auth/login', json=credentials).status_code == 401
    credentials['password'] = 'Replacement-password-123'
    assert client.post('/api/v1/auth/login', json=credentials).status_code == 200


def test_expired_recovery_and_google_only_account(store):
    from app.models import PasswordReset
    from app import db
    from app.email_service import email_service
    client, _, _ = store
    email_service.sent_emails.clear()
    # The fixture account has no password: recovery must not create a password for it.
    assert client.post('/api/v1/auth/forgot-password', json={'email':'regression@example.com'}).status_code == 202
    assert not email_service.sent_emails
    client.post('/api/v1/auth/register', json={'email':'expired@example.com','password':'Original-password-123','full_name':'Expired'})
    client.post('/api/v1/auth/forgot-password', json={'email':'expired@example.com'})
    token = re.search(r'#token=([\w-]+)', email_service.sent_emails[0]['body_text'])[1]
    async def expire():
        async with db.SessionLocal() as session:
            item = await session.scalar(select(PasswordReset))
            item.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await session.commit()
    asyncio.run(expire())
    assert client.post('/api/v1/auth/reset-password', json={'token':token,'password':'Replacement-password-123'}).status_code == 400


def test_disabled_email_and_delivery_failure_are_not_reported_as_delivery(store,monkeypatch):
    from app.config import get_settings
    from app.email_service import email_service
    from app.models import PasswordReset
    from app import db
    from sqlalchemy import func
    from unittest.mock import AsyncMock
    client,_,_=store
    client.post('/api/v1/auth/register',json={'email':'delivery@example.com','password':'Original-password-123','full_name':'Delivery'})
    monkeypatch.setattr(get_settings(),'email_provider','disabled')
    for email in ('delivery@example.com','unknown@example.com'):
        assert client.post('/api/v1/auth/forgot-password',json={'email':email}).status_code==503
    monkeypatch.setattr(get_settings(),'email_provider','brevo')
    monkeypatch.setattr(get_settings(),'brevo_api_key',None)
    assert client.post('/api/v1/auth/forgot-password',json={'email':'delivery@example.com'}).status_code==503
    monkeypatch.setattr(get_settings(),'email_provider','memory')
    monkeypatch.setattr(email_service,'send_email',AsyncMock(return_value=False))
    assert client.post('/api/v1/auth/forgot-password',json={'email':'delivery@example.com'}).status_code==202
    async def count():
        async with db.SessionLocal() as session:
            return await session.scalar(select(func.count(PasswordReset.user_id)))
    assert asyncio.run(count())==0
