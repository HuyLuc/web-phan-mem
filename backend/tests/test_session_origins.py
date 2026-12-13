from pydantic import AnyHttpUrl
from test_backend_regressions import store


def configure(monkeypatch, environment='development'):
    from app.config import get_settings
    settings = get_settings()
    monkeypatch.setattr(settings, 'app_env', environment)
    monkeypatch.setattr(settings, 'frontend_url', AnyHttpUrl('http://localhost:5173'))


def test_session_restores_on_both_local_hosts_and_logout_works(store, monkeypatch):
    configure(monkeypatch)
    client, _, _ = store
    credentials = {'email': 'local-session@example.com', 'password': 'Local-session-password-123', 'full_name': 'Session Test'}
    assert client.post('/api/v1/auth/register', json=credentials).status_code == 201
    for origin in ('http://127.0.0.1:5173', 'http://localhost:5173', 'http://[::1]:5173'):
        restored = client.post('/api/v1/auth/refresh', headers={'Origin': origin})
        assert restored.status_code == 200
        assert restored.json()['user']['email'] == credentials['email']
    assert client.post('/api/v1/auth/logout', headers={'Origin':'http://127.0.0.1:5173'}).status_code == 200
    assert client.post('/api/v1/auth/refresh', headers={'Origin':'http://127.0.0.1:5173'}).status_code == 401


def test_development_rejects_other_origins_without_consuming_cookie(store, monkeypatch):
    configure(monkeypatch)
    client, _, _ = store
    client.post('/api/v1/auth/register', json={'email':'bad-origin@example.com','password':'Local-session-password-123','full_name':'Session'})
    for origin in ('https://localhost:5173','http://127.0.0.1:5174','http://localhost.attacker.example:5173','https://attacker.example','null'):
        assert client.post('/api/v1/auth/refresh', headers={'Origin':origin}).status_code == 403
    assert client.post('/api/v1/auth/refresh', headers={'Origin':'http://localhost:5173'}).status_code == 200


def test_production_origin_has_no_loopback_aliases(store, monkeypatch):
    from app.config import frontend_origins
    client, _, _ = store
    client.post('/api/v1/auth/register', json={'email':'production-origin@example.com','password':'Local-session-password-123','full_name':'Session'})
    configure(monkeypatch, 'production')
    assert frontend_origins() == ['http://localhost:5173']
    assert client.post('/api/v1/auth/refresh', headers={'Origin':'http://127.0.0.1:5173'}).status_code == 403
    assert client.post('/api/v1/auth/refresh', headers={'Origin':'http://localhost:5173'}).status_code == 200


def test_public_domain_in_development_does_not_allow_loopback(store, monkeypatch):
    from app.config import frontend_origins, get_settings
    configure(monkeypatch)
    monkeypatch.setattr(get_settings(),'frontend_url',AnyHttpUrl('https://shop.example.com'))
    assert frontend_origins() == ['https://shop.example.com']


def test_cors_accepts_local_alias_but_not_external_origin(store):
    client, _, _ = store
    for origin, expected in (('http://127.0.0.1:5173', 200), ('https://attacker.example', 400)):
        response = client.options('/api/v1/auth/refresh', headers={
            'Origin': origin, 'Access-Control-Request-Method': 'POST',
        })
        assert response.status_code == expected
        assert response.headers.get('access-control-allow-origin') == (origin if expected == 200 else None)
