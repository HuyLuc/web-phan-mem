import asyncio
from sqlalchemy import select
from test_backend_regressions import store


def register(client, email, code=None):
    return client.post('/api/v1/auth/register', json={
        'email': email, 'password': 'Referral-test-password-123',
        'full_name': 'Referral test', 'referral_code': code,
    })


def test_referral_normalization_and_persisted_attribution(store):
    from app import db
    from app.models import User
    client, _, _ = store
    owner = register(client, 'ref-owner@example.com')
    assert owner.status_code == 201
    code = owner.json()['user']['referral_code']
    customer = register(client, 'referred@example.com', '  ' + code.lower() + '  ')
    assert customer.status_code == 201
    assert customer.json()['user']['role'] == 'customer'

    async def check():
        async with db.SessionLocal() as session:
            referrer = await session.scalar(select(User).where(User.email == 'ref-owner@example.com'))
            referred = await session.scalar(select(User).where(User.email == 'referred@example.com'))
            assert referred.referred_by_id == referrer.id
    asyncio.run(check())


def test_invalid_and_inactive_code_do_not_create_accounts(store):
    from app import db
    from app.models import User
    client, _, _ = store
    assert register(client, 'bad-ref@example.com', 'NONEXISTENT').status_code == 400
    owner = register(client, 'inactive-ref@example.com')
    code = owner.json()['user']['referral_code']

    async def deactivate():
        async with db.SessionLocal() as session:
            owner = await session.scalar(select(User).where(User.email == 'inactive-ref@example.com'))
            owner.is_active = False
            await session.commit()
    asyncio.run(deactivate())
    assert register(client, 'inactive-target@example.com', code).status_code == 400

    async def check():
        async with db.SessionLocal() as session:
            assert await session.scalar(select(User).where(User.email.in_(['bad-ref@example.com', 'inactive-target@example.com']))) is None
    asyncio.run(check())
    # A customer can correct/remove an invalid code and retry the same email.
    assert register(client, 'bad-ref@example.com', '').status_code == 201


def test_blank_optional_code_and_self_referral(store):
    client, _, _ = store
    assert register(client, 'blank-ref@example.com', '   ').status_code == 201
    owner = register(client, 'self-ref@example.com')
    assert register(client, 'self-ref@example.com', owner.json()['user']['referral_code']).status_code == 400
