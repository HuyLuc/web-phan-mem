from installer_fixture import add_installer
from test_backend_regressions import store


def test_verified_review_moderation_edit_and_refund(store):
    client, admin, ids = store
    route='/api/v1/products/regression/my-review'
    public='/api/v1/products/regression/reviews'
    body={'rating':4,'body':'Phần mềm dễ sử dụng và hoạt động tốt.'}
    assert client.put(route,json=body).status_code==401
    assert client.put(route,headers=admin,json=body).status_code==403
    add_installer(ids[5])
    order=client.post('/api/v1/orders/checkout',headers=admin,json={'plan_id':str(ids[1])})
    assert order.status_code==201,order.text
    assert client.get(route,headers=admin).json()['eligible'] is True
    assert client.put(route,headers=admin,json={**body,'rating':True}).status_code==422
    created=client.put(route,headers=admin,json=body)
    assert created.status_code==200,created.text
    assert created.json()['created_at'].endswith(('Z','+00:00'))
    review_id=created.json()['id']
    assert created.json()['status']=='pending'
    assert client.get(public).json()['total']==0
    moderation='/api/v1/admin/reviews/'+review_id
    assert client.patch(moderation,headers=admin,json={'status':'approved','note':'Đánh giá có nội dung hợp lệ'}).status_code==200
    result=client.get(public).json()
    assert result['total']==1 and result['average']==4
    assert result['items'][0]['verified_purchase'] is True
    assert 'email' not in result['items'][0] and 'user_id' not in result['items'][0]
    assert client.put(route,headers=admin,json={**body,'rating':2}).json()['id']==review_id
    assert client.get(public).json()['total']==0
    assert client.get('/api/v1/admin/reviews',headers=admin).json()['total']==1
    assert client.patch(moderation,headers=admin,json={'status':'approved','note':'Nội dung vẫn hợp lệ dù điểm thấp'}).status_code==200
    refund=client.post('/api/v1/admin/orders/'+order.json()['id']+'/refund',headers=admin,json={'refund_method':'WALLET','refund_reason':'Yêu cầu kiểm tra hoàn tiền'})
    assert refund.status_code==200
    assert client.get(public).json()['total']==0
    assert client.get(route,headers=admin).json()['eligible'] is False
    assert client.patch(moderation,headers=admin,json={'status':'approved','note':'Không thể duyệt sau hoàn tiền'}).status_code==409
    assert client.delete(route,headers=admin).status_code==200
    assert client.get(route,headers=admin).json()['review'] is None


def test_customers_cannot_moderate_or_review_unpublished_products(store):
    client, admin, ids=store
    customer=client.post('/api/v1/auth/register',json={'email':'review-other@example.com','password':'Customer-password-123','full_name':'Other Customer'}).json()
    headers={'Authorization':'Bearer '+customer['access_token']}
    assert client.get('/api/v1/admin/reviews',headers=headers).status_code==403
    assert client.put('/api/v1/products/regression/my-review',headers=headers,json={'rating':5,'body':'Không mua hàng vẫn muốn đánh giá'}).status_code==403
    draft=client.post('/api/v1/admin/products',headers=admin,json={'slug':'hidden-review','name':'Draft','short_description':'Draft','content_md':'','is_free':False,'status':'draft'})
    assert draft.status_code==201
    assert client.get('/api/v1/products/hidden-review/reviews').status_code==404
