import json
from datetime import datetime, timedelta, timezone
from uuid import UUID

import httpx
import pytest
from payos import AsyncPayOS, PayOS

from test_backend_regressions import store

KEY = 'isolated-payos-checksum-not-a-live-key'
crypto = PayOS(client_id='test-client', api_key='test-api', checksum_key=KEY).crypto


def signed(data):
    return {'code': '00', 'desc': 'success', 'data': data,
            'signature': crypto.create_signature_from_object(data, KEY)}


@pytest.fixture
def gateway(store, monkeypatch):
    from app.config import get_settings
    from app import payos_gateway
    monkeypatch.setattr(get_settings(), 'payment_provider', 'payos')
    state = {'created': None, 'event': None, 'get_count': 0, 'response_change': {}}

    def handler(request):
        if request.method == 'POST':
            payload = json.loads(request.content)
            expected = crypto.create_signature_of_payment_request(payload, KEY)
            assert payload['signature'] == expected
            if state.get('purchase'):
                assert payload['returnUrl'].endswith('/tai-khoan?tab=licenses&purchase=' + state['purchase'])
            else:
                assert payload['returnUrl'].startswith('http://localhost:5173/tai-khoan?payment_deposit=')
            assert payload['cancelUrl'].endswith('&payment_cancelled=1')
            assert payload['expiredAt'] > datetime.now(timezone.utc).timestamp()
            state['created'] = payload
            data = {'bin': '970422', 'accountNumber': '0123456789', 'accountName': 'NOVIX TEST',
                    'amount': payload['amount'], 'description': payload['description'],
                    'orderCode': payload['orderCode'], 'currency': 'VND',
                    'paymentLinkId': 'test-payment-link', 'status': 'PENDING',
                    'checkoutUrl': 'https://pay.payos.vn/web/test-payment-link', 'qrCode': '000201TESTQR'}
            data.update(state['response_change'])
            return httpx.Response(200, json=signed(data))
        state['get_count'] += 1
        payload = state['created']
        event = state['event']
        data = {'id': 'test-payment-link', 'orderCode': payload['orderCode'], 'amount': payload['amount'],
                'amountPaid': event['amount'], 'amountRemaining': max(0, payload['amount'] - event['amount']),
                'status': 'PAID', 'createdAt': '2026-12-15T00:00:00Z',
                'transactions': [{'reference': event['reference'], 'amount': event['amount'],
                                  'accountNumber': event['accountNumber'], 'description': event['description'],
                                  'virtualAccountNumber': event.get('virtualAccountNumber'),
                                  'transactionDateTime': event['transactionDateTime']}]}
        if state.get('unconfirmed'):
            data['transactions'] = []
        return httpx.Response(200, json=signed(data))

    def mock_client():
        return AsyncPayOS(client_id='test-client', api_key='test-api', checksum_key=KEY,
                          max_retries=0, http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))

    monkeypatch.setattr(payos_gateway, 'client', mock_client)
    return store, state


def deposit_and_event(gateway, amount=50000):
    (client, headers, _), state = gateway
    response = client.post('/api/v1/wallet/deposits', headers=headers, json={'amount_vnd': 50000})
    assert response.status_code == 201, response.text
    deposit = response.json()
    event = {'orderCode': state['created']['orderCode'], 'amount': amount,
             'description': 'gateway normalized description', 'accountNumber': '0123456789',
             'reference': 'FT-UNIQUE-PAYOS-REFERENCE', 'transactionDateTime': '2026-12-15 11:00:00',
             'currency': 'VND', 'paymentLinkId': 'test-payment-link', 'code': '00', 'desc': 'success'}
    state['event'] = event
    return deposit, event


def test_payos_create_and_signed_duplicate_webhook(gateway):
    (client, headers, _), state = gateway
    deposit, event = deposit_and_event(gateway)
    assert deposit['payment_provider'] == 'payos'
    assert deposit['qr_url'].startswith('data:image/png;base64,')
    assert deposit['payment_url'].startswith('https://pay.payos.vn/')
    assert deposit['bank_info']['account_no'] == '0123456789'
    assert deposit['payment_description'] == deposit['deposit_code']
    callback = signed(event)
    callback['success'] = True
    result = client.post('/api/v1/webhooks/payos', json=callback)
    assert result.status_code == 200, result.text
    assert result.json()['success'] is True
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 150000
    duplicate = client.post('/api/v1/webhooks/payos', json=callback)
    assert duplicate.status_code == 200
    assert duplicate.json()['status'] == 'duplicate'
    wallet = client.get('/api/v1/wallet', headers=headers).json()
    assert wallet['balance_vnd'] == 150000 and len(wallet['transactions']) == 1
    assert client.get('/api/v1/wallet/deposits/' + deposit['id'], headers=headers).json()['status'] == 'PAID'
    assert state['get_count'] == 2


def test_payos_credits_actual_amount_not_requested(gateway):
    (client, headers, _), _ = gateway
    deposit, event = deposit_and_event(gateway, 20000)
    assert client.post('/api/v1/webhooks/payos', json=signed(event)).status_code == 200
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 120000
    record = client.get('/api/v1/wallet/deposits/' + deposit['id'], headers=headers).json()
    assert record['actual_amount_vnd'] == 20000 and record['status'] == 'PAID_MISMATCH'


def test_payos_verified_virtual_account_can_receive(gateway):
    (client, headers, _), _ = gateway
    _, event = deposit_and_event(gateway)
    event['virtualAccountNumber'] = event['accountNumber']
    event['accountNumber'] = 'primary-account-behind-va'
    assert client.post('/api/v1/webhooks/payos', json=signed(event)).status_code == 200
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 150000


def test_forged_signature_and_invalid_json_cannot_credit(gateway):
    (client, headers, _), state = gateway
    _, event = deposit_and_event(gateway)
    callback = signed(event)
    callback['data']['amount'] = 999999
    assert client.post('/api/v1/webhooks/payos', json=callback).status_code == 400
    assert client.post('/api/v1/webhooks/payos', content=b'not-json').status_code == 400
    assert client.post('/api/v1/webhooks/payos', content=b'x' * 65537).status_code == 413
    assert state['get_count'] == 0
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 100000


@pytest.mark.parametrize('field,value', [('currency', 'USD'), ('paymentLinkId', 'foreign-link'),
                                       ('accountNumber', 'another-account'), ('amount', 0)])
def test_signed_but_mismatched_payment_rejected(gateway, field, value):
    (client, headers, _), _ = gateway
    _, event = deposit_and_event(gateway)
    event[field] = value
    assert client.post('/api/v1/webhooks/payos', json=signed(event)).status_code == 400
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 100000


def test_provider_refetch_must_confirm_transaction(gateway):
    (client, headers, _), state = gateway
    _, event = deposit_and_event(gateway)
    state['unconfirmed'] = True
    assert client.post('/api/v1/webhooks/payos', json=signed(event)).status_code == 503
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 100000


def test_confirmation_probe_unknown_order_cannot_credit(gateway):
    (client, headers, _), state = gateway
    _, event = deposit_and_event(gateway)
    event['orderCode'] = 123
    result = client.post('/api/v1/webhooks/payos', json=signed(event))
    assert result.status_code == 200 and result.json()['status'] == 'unknown_order'
    assert state['get_count'] == 0
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 100000


@pytest.mark.parametrize('change', [{'currency': 'USD'}, {'amount': 1},
                                  {'checkoutUrl': 'https://untrusted.example/checkout'}])
def test_invalid_create_response_never_displayed(gateway, change):
    (client, headers, _), state = gateway
    state['response_change'] = change
    assert client.post('/api/v1/wallet/deposits', headers=headers, json={'amount_vnd': 50000}).status_code == 502
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 100000


def test_return_parameters_and_generic_webhook_cannot_mark_paid(gateway):
    (client, headers, _), _ = gateway
    deposit, _ = deposit_and_event(gateway)
    result = client.get('/api/v1/wallet/deposits/' + deposit['id'] + '?status=PAID', headers=headers)
    assert result.json()['status'] == 'PENDING'
    assert client.get('/api/v1/wallet', headers=headers).json()['balance_vnd'] == 100000
    generic = client.post('/api/v1/webhooks/bank', headers={'Authorization': 'Bearer regression-webhook-secret'},
                          json={'id': 'generic', 'amount': 50000, 'description': deposit['deposit_code']})
    assert generic.status_code == 503


def run_reconcile(apply=True):
    import asyncio
    from app.reconcile import reconcile
    return asyncio.run(reconcile(apply=apply, now=datetime.now(timezone.utc) + timedelta(minutes=4)))


def test_reconciliation_dry_run_then_late_webhook(gateway):
    (client, headers, _), _ = gateway
    _, event = deposit_and_event(gateway)
    assert run_reconcile(False)["eligible"] == 1
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000
    assert run_reconcile()["credited"] == 1
    assert run_reconcile()["checked"] == 0
    assert client.post("/api/v1/webhooks/payos", json=signed(event)).json()["status"] == "duplicate"
    wallet = client.get("/api/v1/wallet", headers=headers).json()
    assert wallet["balance_vnd"] == 150000 and len(wallet["transactions"]) == 1


@pytest.mark.parametrize("fault", ["amount", "account", "missing", "timeout"])
def test_reconciliation_fails_closed(gateway, fault, monkeypatch):
    (client, headers, _), state = gateway
    _, event = deposit_and_event(gateway, 20000 if fault == "amount" else 50000)
    if fault == "account":
        event["accountNumber"] = "another-account"
    if fault == "missing":
        state["unconfirmed"] = True
    if fault == "timeout":
        from unittest.mock import AsyncMock
        monkeypatch.setattr("app.payos_gateway.retrieve_link", AsyncMock(side_effect=TimeoutError))
    result = run_reconcile()
    assert result["failed" if fault == "timeout" else "review"] == 1
    assert client.get("/api/v1/wallet", headers=headers).json()["balance_vnd"] == 100000
