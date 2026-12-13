from test_backend_regressions import store


def test_filters_search_and_pagination_are_combined_before_limit(store):
    client, admin, ids = store
    for index in range(14):
        body = {'slug':f'filter-{index}','name':f'Ứng dụng {index}','short_description':'Mô tả','content_md':'','is_free':True,'status':'published'}
        created = client.post('/api/v1/admin/products',headers=admin,json=body)
        assert created.status_code == 201
    body = {'slug':'anh-dep','name':'Ảnh Đẹp','short_description':'Chỉnh ảnh chuyên nghiệp','content_md':'','is_free':False,'status':'published'}
    product = client.post('/api/v1/admin/products',headers=admin,json=body).json()
    path = '/api/v1/admin/products/'+product['id']+'/discovery'
    metadata = {'category':'creative','operating_systems':['windows','macos']}
    assert client.put(path,headers=admin,json=metadata).status_code == 200
    assert client.get(path,headers=admin).json() == metadata
    query = '/api/v1/products?operating_system=windows&category=creative&is_free=false&limit=1&q=anh%20dep'
    result = client.get(query)
    assert result.status_code == 200, result.text
    assert [item['slug'] for item in result.json()] == ['anh-dep']
    assert result.json()[0]['operating_systems'] == ['windows','macos']
    assert client.get(query+'&offset=1').json() == []
    assert client.get('/api/v1/products?operating_system=linux').json() == []
    assert client.get('/api/v1/products?q=%25').json() == []
    assert len(client.get('/api/v1/products?q=ẢNH%20ĐẸP').json()) == 1
    assert client.get('/api/v1/products?category=invalid').status_code == 422
    assert client.put(path,json=metadata).status_code == 401
    assert client.put(path,headers=admin,json={'category':'creative','operating_systems':['android']}).status_code == 422
    # Editing the original product form must not clear discovery metadata.
    assert client.put('/api/v1/admin/products/'+product['id'],headers=admin,json={**body,'name':'Ảnh Đẹp Mới'}).status_code == 200
    assert client.get(path,headers=admin).json() == metadata
