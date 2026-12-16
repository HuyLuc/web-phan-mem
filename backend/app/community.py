"""Guest submissions remain private until reviewed. Email consent is independent of accounts."""
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from html import escape
import secrets
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import delete, desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit, utc
from .auth import admin_user, check_challenge, current_user, optional_current_user, rate_limit, signature_key
from .config import get_settings
from .db import get_session
from .email_service import email_service
from .installers import latest_installers
from .models import CommunityIdea, IdeaVote, Product, ProductNotice, ProductPlan, Subscriber

router = APIRouter(prefix="/api/v1", tags=["community"])
DB = Annotated[AsyncSession, Depends(get_session)]


class GuestForm(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    challenge: str = Field(default="", max_length=2048)
    website: str = Field(default="", max_length=0)


class Proposal(GuestForm):
    title: str = Field(min_length=5, max_length=100)
    body: str = Field(min_length=15, max_length=1500)


class Signup(GuestForm):
    email: EmailStr = Field(max_length=255)
    consent: Literal[True]


class Action(BaseModel):
    token: str = Field(min_length=32, max_length=160)


class Moderation(BaseModel):
    status: Literal["public", "hidden", "pending"]


def ideas_query():
    votes = select(func.count()).select_from(IdeaVote).where(IdeaVote.idea_id == CommunityIdea.id)
    return select(CommunityIdea, votes.scalar_subquery().label("votes"))


def idea_view(item, votes):
    return dict(id=item.id, title=item.title, body=item.body, editorial=item.editorial, votes=votes)


@router.get("/community/ideas")
async def public_ideas(session: DB, offset: int = Query(0, ge=0), user=Depends(optional_current_user)):
    query = ideas_query().where(CommunityIdea.status == "public")
    rows = (await session.execute(query.order_by(desc("votes"), CommunityIdea.created_at.desc(),
                                                 CommunityIdea.id).offset(offset).limit(21))).all()
    voted = set()
    if user and rows:
        voted = set(await session.scalars(select(IdeaVote.idea_id).where(
            IdeaVote.user_id == user.id, IdeaVote.idea_id.in_([item.id for item, _ in rows]))))
    return {"items": [dict(**idea_view(item, count), voted=item.id in voted) for item, count in rows[:20]],
            "more": len(rows) > 20}


@router.post("/community/ideas", status_code=201)
async def propose(body: Proposal, request: Request, session: DB):
    rate_limit(request)
    await check_challenge(body.challenge)
    session.add(CommunityIdea(title=body.title, body=body.body))
    await session.commit()
    return {"status": "pending"}


@router.put("/community/ideas/{idea_id}/vote")
@router.delete("/community/ideas/{idea_id}/vote")
async def vote(idea_id: UUID, request: Request, session: DB, user=Depends(current_user)):
    idea = await session.get(CommunityIdea, idea_id, with_for_update=True)
    if not idea or idea.status != "public":
        raise HTTPException(404, "Ý tưởng chưa được công khai.")
    key = (idea_id, user.id)
    existing = await session.get(IdeaVote, key)
    if request.method == "PUT" and not existing:
        session.add(IdeaVote(idea_id=idea_id, user_id=user.id))
    elif request.method == "DELETE" and existing:
        await session.delete(existing)
    await session.commit()
    return {"voted": request.method == "PUT"}


@router.get("/admin/community", dependencies=[Depends(admin_user)])
async def moderation_queue(session: DB, status: Literal["pending", "public", "hidden"] = "pending",
                           offset: int = Query(0, ge=0), sort: Literal["latest", "votes"] = "latest"):
    query = ideas_query().where(CommunityIdea.status == status)
    if sort == "votes":
        query = query.order_by(desc("votes"))
    group = query.order_by(None).subquery()
    totals = await session.execute(select(func.count(), func.coalesce(func.sum(group.c.votes), 0))
                                   .select_from(group))
    ideas, votes = totals.one()
    rows = (await session.execute(query.order_by(CommunityIdea.created_at.desc(), CommunityIdea.id)
                                  .offset(offset).limit(21))).all()
    count = await session.scalar(select(func.count(Subscriber.id)).where(Subscriber.confirmed_at.is_not(None)))
    return {"items": [idea_view(item, n) for item, n in rows[:20]], "more": len(rows) > 20,
            "subscribers": count, "ideas": ideas, "votes": int(votes)}


@router.patch("/admin/community/{idea_id}")
async def moderate(idea_id: UUID, body: Moderation, session: DB, user=Depends(admin_user)):
    item = await session.get(CommunityIdea, idea_id, with_for_update=True)
    if not item:
        raise HTTPException(404, "Không tìm thấy ý tưởng.")
    audit(session, user, "idea." + body.status, item.id, "Duyệt đề xuất")
    item.status = body.status
    await session.commit()
    return {"status": body.status}


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def unsubscribe_token(subscriber_id):
    signature = hmac.new(signature_key().encode(), f"novix-unsubscribe:{subscriber_id}".encode(),
                         hashlib.sha256).hexdigest()
    return f"{subscriber_id}.{signature}"


def site():
    return str(get_settings().frontend_url).rstrip("/")


@router.post("/community/subscribe", status_code=202)
async def subscribe(body: Signup, request: Request, session: DB):
    rate_limit(request)
    await check_challenge(body.challenge)
    if not email_service.is_configured():
        raise HTTPException(503, "Chưa thể gửi thư xác nhận. Hãy thử lại sau.")
    address = str(body.email).lower()
    now = datetime.now(timezone.utc)
    await session.execute(delete(Subscriber).where(Subscriber.confirmed_at.is_(None),
                                                   Subscriber.requested_at < now - timedelta(days=7)))
    item = await session.scalar(select(Subscriber).where(Subscriber.email == address).with_for_update())
    accepted = {"status": "accepted"}
    if item and (item.confirmed_at or utc(item.requested_at) > now - timedelta(minutes=15)):
        await session.commit()
        return accepted
    if not item:
        item = Subscriber(email=address)
        session.add(item)
    token = secrets.token_urlsafe(32)
    item.token_hash = digest(token)
    item.requested_at = now
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        return accepted
    link = f"{site()}/nhan-tin#confirm={token}"
    cancel = f"{site()}/nhan-tin#unsubscribe={unsubscribe_token(item.id)}"
    message = "Xác nhận để nhận email khi NOVIX ra mắt phần mềm. Liên kết có hiệu lực 24 giờ."
    sent = await email_service.send_email(
        address, "Xác nhận nhận tin từ NOVIX",
        f'<p>{message}</p><p><a href="{escape(link)}">Xác nhận đăng ký</a></p>'
        f'<p>Nếu bạn không yêu cầu, hãy bỏ qua hoặc <a href="{escape(cancel)}">hủy đăng ký</a>.</p>',
        f"{message}\n{link}\nBỏ qua nếu bạn không yêu cầu. Hủy đăng ký: {cancel}")
    if not sent:
        await session.rollback()
        raise HTTPException(503, "Chưa gửi được email. Vui lòng thử lại sau.")
    await session.commit()
    return accepted


@router.post("/community/confirm")
async def confirm(body: Action, session: DB):
    item = await session.scalar(select(Subscriber).where(Subscriber.token_hash == digest(body.token))
                                .with_for_update())
    now = datetime.now(timezone.utc)
    if not item or utc(item.requested_at) < now - timedelta(hours=24):
        raise HTTPException(400, "Liên kết đã hết hạn hoặc đã được sử dụng.")
    item.token_hash = None
    item.confirmed_at = now
    await session.commit()
    return {"status": "confirmed"}


@router.post("/community/unsubscribe")
async def unsubscribe(body: Action, session: DB):
    try:
        key = UUID(body.token.split(".")[0])
    except ValueError:
        raise HTTPException(400, "Liên kết không hợp lệ.") from None
    if not hmac.compare_digest(body.token.encode(), unsubscribe_token(key).encode()):
        raise HTTPException(400, "Liên kết không hợp lệ.")
    await session.execute(delete(Subscriber).where(Subscriber.id == key))
    await session.commit()
    return {"status": "removed"}


async def announce(session, slug, send=False, actor=None):
    product = await session.scalar(select(Product).where(Product.slug == slug, Product.status == "published"))
    if not product or not await latest_installers(session, product.id):
        raise ValueError("Sản phẩm chưa có bộ cài công khai.")
    if not product.is_free and not await session.scalar(select(ProductPlan.id).where(
            ProductPlan.product_id == product.id, ProductPlan.is_active.is_(True))):
        raise ValueError("Sản phẩm chưa có gói giá.")
    sent = select(ProductNotice.subscriber_id).where(ProductNotice.product_id == product.id)
    ids = list(await session.scalars(select(Subscriber.id).where(
        Subscriber.confirmed_at.is_not(None), Subscriber.id.not_in(sent)).limit(50)))
    stats = {"eligible": len(ids), "sent": 0, "failed": 0}
    if not send:
        return stats
    product_id, name = product.id, product.name
    if actor:
        audit(session, actor, "notice.start", product_id, "Bắt đầu gửi thông báo")
        await session.commit()
    for key in ids:
        item = await session.get(Subscriber, key, with_for_update=True)
        if not item or not item.confirmed_at or await session.get(ProductNotice, (product_id, key)):
            await session.rollback()
            continue
        link = f"{site()}/san-pham/{slug}"
        cancel = f"{site()}/nhan-tin#unsubscribe={unsubscribe_token(key)}"
        ok = await email_service.send_email(
            item.email, f"NOVIX vừa ra mắt {name}",
            f'<p><a href="{escape(link)}">Xem {escape(name)}</a></p><p><a href="{escape(cancel)}">Hủy nhận tin</a></p>',
            f"{name}\n{link}\nHủy nhận tin: {cancel}", idempotency_key=f"launch-{product_id}-{key}")
        if ok:
            session.add(ProductNotice(product_id=product_id, subscriber_id=key))
            await session.commit()
            stats["sent"] += 1
        else:
            await session.rollback()
            stats["failed"] += 1
    return stats


@router.get("/admin/community/notices/{slug}", dependencies=[Depends(admin_user)])
@router.post("/admin/community/notices/{slug}", dependencies=[Depends(admin_user)])
async def product_notice(slug: str, request: Request, session: DB, user=Depends(admin_user)):
    try:
        return await announce(session, slug, send=request.method == "POST", actor=user)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None
