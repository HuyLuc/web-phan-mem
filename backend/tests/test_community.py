import asyncio
import re
from unittest.mock import AsyncMock

from fastapi import HTTPException

from installer_fixture import add_installer
from test_backend_regressions import store

api = "/api/v1/community/"
admin = "/api/v1/admin/community"
idea = {"title": "Đổi tên hàng loạt", "body": "Nhóm các ảnh theo ngày chụp rồi đặt tên."}
signup = {"email": "Reader@example.com", "consent": True}


def test_moderation_and_votes(store):
    c, h, _ = store
    assert c.post(api + "ideas", json=idea).status_code == 201
    assert c.get(api + "ideas").json()["items"] == []
    assert c.get(admin).status_code == 401
    item = c.get(admin, headers=h).json()["items"][0]
    path = admin + "/" + item["id"]
    vote = api + "ideas/" + item["id"] + "/vote"
    assert c.put(vote, headers=h).status_code == 404
    assert c.patch(path, json={"status": "public"}).status_code == 401
    assert c.patch(path, json={"status": "public"}, headers=h).is_success
    assert c.put(vote).status_code == 401
    for _ in range(2):
        assert c.put(vote, headers=h).is_success
    row = c.get(api + "ideas", headers=h).json()["items"][0]
    assert row["votes"] == 1 and row["voted"]
    assert c.delete(vote, headers=h).is_success
    assert c.get(api + "ideas").json()["items"][0]["votes"] == 0
    assert c.patch(path, json={"status": "hidden"}, headers=h).is_success
    assert c.get(api + "ideas").json()["items"] == []


def test_spam_and_consent(store, monkeypatch):
    c, _, _ = store
    assert c.post(api + "ideas", json={**idea, "website": "bot"}).status_code == 422
    assert c.post(api + "subscribe", json={**signup, "consent": False}).status_code == 422
    monkeypatch.setattr("app.community.check_challenge", AsyncMock(side_effect=HTTPException(400)))
    assert c.post(api + "ideas", json=idea).status_code == 400
    assert c.post(api + "subscribe", json=signup).status_code == 400


def test_consent_delivery_once_and_withdrawal(store):
    c, h, ids = store
    from app import db
    from app.community import announce, email_service
    email_service.sent_emails.clear()
    add_installer(ids[5])
    async def send():
        async with db.SessionLocal() as session:
            return await announce(session, "regression", send=True)
    for _ in range(2):
        assert c.post(api + "subscribe", json=signup).status_code == 202
    assert len(email_service.sent_emails) == 1
    assert asyncio.run(send())["eligible"] == 0
    msg = email_service.sent_emails[0]["body_text"]
    token = re.search(r"#confirm=(.*)", msg)[1]
    assert c.post(api + "confirm", json={"token": token}).is_success
    assert c.post(api + "confirm", json={"token": token}).status_code == 400
    assert c.get(admin, headers=h).json()["subscribers"] == 1
    assert c.post(admin + "/notices/regression").status_code == 401
    assert c.get(admin + "/notices/regression", headers=h).json()["eligible"] == 1
    assert asyncio.run(send())["sent"] == 1
    assert asyncio.run(send())["eligible"] == 0
    cancel = re.search(r"#unsubscribe=(.*)", email_service.sent_emails[-1]["body_text"])[1]
    assert c.post(api + "unsubscribe", json={"token": cancel + "x"}).status_code == 400
    assert c.post(api + "unsubscribe", json={"token": cancel}).is_success
    assert c.get(admin, headers=h).json()["subscribers"] == 0


def test_failed_delivery_can_retry(store, monkeypatch):
    c, _, _ = store
    mock = AsyncMock(side_effect=[False, True])
    monkeypatch.setattr("app.community.email_service.send_email", mock)
    assert c.post(api + "subscribe", json=signup).status_code == 503
    assert c.post(api + "subscribe", json=signup).status_code == 202
    assert mock.await_count == 2
