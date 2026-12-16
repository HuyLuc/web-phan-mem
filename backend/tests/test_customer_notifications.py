from installer_fixture import add_installer
import asyncio
from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from test_backend_regressions import store


def test_notifications_follow_orders_refunds_and_ownership(store):
    client, headers, ids = store
    add_installer(ids[5])
    order = client.post('/api/v1/orders/checkout',headers=headers,json={'plan_id':str(ids[1])})
    assert order.status_code == 201, order.text
    inbox = client.get('/api/v1/notifications',headers=headers).json()
    assert inbox['total'] == 1 and inbox['unread_count'] == 1
    notification = inbox['items'][0]
    assert notification['created_at'].endswith(('Z','+00:00'))
    assert 'license_key' not in notification['body']
    other = client.post('/api/v1/auth/register',json={'email':'notification-other@example.com','password':'Other-password-123','full_name':'Other'}).json()
    other_headers={'Authorization':'Bearer '+other['access_token']}
    assert client.get('/api/v1/notifications',headers=other_headers).json()['total'] == 0
    assert client.post('/api/v1/notifications/'+notification['id']+'/read',headers=other_headers).status_code == 404
    assert client.post('/api/v1/notifications/'+notification['id']+'/read',headers=headers).status_code == 200
    assert client.get('/api/v1/notifications?unread_only=true',headers=headers).json()['total'] == 0
    refunded=client.post('/api/v1/admin/orders/'+order.json()['id']+'/refund',headers=headers,json={'refund_method':'WALLET','refund_reason':'Kiểm tra hoàn tiền'})
    assert refunded.status_code==200,refunded.text
    assert client.get('/api/v1/notifications',headers=headers).json()['total'] == 2
    assert client.post('/api/v1/notifications/read-all',headers=headers).status_code == 200
    assert client.get('/api/v1/notifications',headers=headers).json()['unread_count'] == 0


def test_expiry_and_release_notifications_do_not_duplicate(store):
    client, headers, ids = store
    from app import db
    from app.models import License
    async def due():
        async with db.SessionLocal() as session:
            license_item = await session.get(License,ids[3])
            license_item.expires_at=datetime.now(timezone.utc)+timedelta(hours=12)
            await session.commit()
    asyncio.run(due())
    for _ in range(2):
        result=client.get('/api/v1/notifications',headers=headers)
        assert result.status_code==200,result.text
        assert result.json()['total']==1
    release=client.post(f'/api/v1/admin/products/{ids[5]}/releases',headers=headers,json={'version':'9.0.0','is_published':True})
    assert release.status_code==201,release.text
    for _ in range(2):
        assert client.patch('/api/v1/admin/releases/'+release.json()['id'],headers=headers,json={'is_published':True}).status_code==200
    assert client.get('/api/v1/notifications',headers=headers).json()['total']==2
