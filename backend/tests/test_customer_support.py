from test_backend_regressions import store


def customer(client, email):
    response = client.post('/api/v1/auth/register', json={'email':email,'password':'Customer-password-123','full_name':'Customer'})
    assert response.status_code == 201, response.text
    return {'Authorization':'Bearer '+response.json()['access_token']}


def test_private_support_conversation_and_admin_workflow(store):
    client, admin, ids = store
    alice = customer(client, 'support-alice@example.com')
    bob = customer(client, 'support-bob@example.com')
    assert client.post('/api/v1/support/tickets', json={'subject':'Help','body':'Help'}).status_code == 401
    assert client.post('/api/v1/support/tickets', headers=alice, json={'subject':'Help','body':'Help','license_id':str(ids[3])}).status_code == 400
    created = client.post('/api/v1/support/tickets', headers=alice, json={'subject':'Cannot activate','body':'Please help with activation'})
    assert created.status_code == 201, created.text
    assert created.json()['created_at'].endswith(('Z','+00:00'))
    ticket_id = created.json()['id']
    route = '/api/v1/support/tickets/' + ticket_id
    assert client.get(route, headers=bob).status_code == 404
    assert client.post(route+'/messages',headers=bob,json={'body':'Not mine'}).status_code == 404
    assert client.get('/api/v1/support/tickets',headers=bob).json()['total'] == 0
    assert client.get('/api/v1/admin/support/tickets',headers=alice).status_code == 403
    reply = client.post('/api/v1/admin/support/tickets/'+ticket_id+'/messages', headers=admin, json={'body':'Try installing the latest release'})
    assert reply.status_code == 201, reply.text
    thread = client.get(route,headers=alice).json()
    assert thread['total'] == 2 and thread['ticket']['status'] == 'in_progress'
    assert thread['messages'][1]['is_staff'] is True
    assert client.patch('/api/v1/admin/support/tickets/'+ticket_id,headers=admin,json={'status':'resolved'}).status_code == 200
    assert client.post(route+'/messages',headers=alice,json={'body':'Still need help'}).status_code == 201
    assert client.get(route,headers=alice).json()['ticket']['status'] == 'open'
    assert client.get(route+'?offset=2',headers=alice).json()['total'] == 3


def test_support_input_and_rate_boundaries(store):
    client, headers, _ = store
    assert client.post('/api/v1/support/tickets',headers=headers,json={'subject':'   ','body':'   '}).status_code == 422
    for index in range(5):
        assert client.post('/api/v1/support/tickets',headers=headers,json={'subject':f'Help {index}','body':'Description'}).status_code == 201
    assert client.post('/api/v1/support/tickets',headers=headers,json={'subject':'One more','body':'Description'}).status_code == 429
