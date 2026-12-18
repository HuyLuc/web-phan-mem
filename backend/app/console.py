"""Admin read models. Public traffic contains only a page category and count."""
from datetime import datetime, timedelta, timezone
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit, utc
from .auth import admin_user
from .config import frontend_origins, get_settings
from .db import get_session
from .email_service import email_service
from .models import AuditLog, CommunityIdea, DailyPageView, DepositOrder, IdeaVote, Order, Subscriber, User

router = APIRouter(prefix="/api/v1", tags=["console"])
DB = Annotated[AsyncSession, Depends(get_session)]
Admin = Annotated[User, Depends(admin_user)]
VN = timezone(timedelta(hours=7))
PAGE_SIZE = 20
_minute = -1
_windows: dict[str, int] = {}


class PageView(BaseModel):
    model_config = ConfigDict(extra="forbid")
    page: Literal["home", "product", "ideas", "blog", "about", "help", "legal"]


def limited(address):
    # A dedicated, bounded per-process budget, independent of the login throttle.
    global _minute
    minute = int(monotonic() // 60)
    if minute != _minute:
        _windows.clear()
        _minute = minute
    if len(_windows) >= 4096 and address not in _windows:
        return True
    count = _windows.get(address, 0)
    if count >= 60:
        return True
    _windows[address] = count + 1
    return False


@router.post("/traffic", status_code=204)
async def traffic(body: PageView, request: Request, session: DB):
    headers = request.headers
    agent = headers.get("user-agent", "").lower()
    if (headers.get("origin") not in frontend_origins() or headers.get("dnt") == "1"
            or headers.get("sec-gpc") == "1" or not agent
            or any(word in agent for word in ("bot", "spider", "crawler", "headless", "lighthouse"))
            or limited(request.client.host if request.client else "local")):
        return Response(status_code=204)
    now = datetime.now(VN)
    insert = sqlite_insert if session.get_bind().dialect.name == "sqlite" else pg_insert
    stmt = insert(DailyPageView).values(day=now.date(), page=body.page, views=1, first_at=utc(now))
    await session.execute(stmt.on_conflict_do_update(
        index_elements=["day", "page"], set_={"views": DailyPageView.views + 1}))
    await session.commit()
    return Response(status_code=204)


class HostStatus(BaseModel):
    checked_at: datetime
    disk_free_gib: float
    ram_free_mib: int
    issues: list[str]
    backup_at: datetime | None
    sync_at: datetime | None
    reconcile_at: datetime | None


class MailStatus(BaseModel):
    at: datetime
    accepted: bool
    provider: str


def snapshot(name, schema):
    try:
        return schema.model_validate_json((get_settings().log_dir / name).read_bytes())
    except (OSError, ValidationError):
        return None


def report_day(session, column):
    # PostgreSQL stores timestamptz, the SQLite test database stores naive UTC.
    if session.get_bind().dialect.name == "sqlite":
        return func.date(func.substr(column, 1, 19), "+7 hours")
    return func.date(func.timezone("Asia/Ho_Chi_Minh", column))


async def operations_snapshot(session: AsyncSession, now: datetime):
    settings = get_settings()
    host = snapshot("ops-status.json", HostStatus)
    mail = snapshot("mail-status.json", MailStatus)
    return dict(
        host=host, stale=not host or now - utc(host.checked_at) > timedelta(minutes=6),
        payment=settings.payment_provider,
        mismatches=await session.scalar(select(func.count(DepositOrder.id)).where(DepositOrder.status == "PAID_MISMATCH")),
        mail_provider=settings.email_provider, mail_configured=email_service.is_configured(),
        last_mail=mail if mail and mail.provider == settings.email_provider else None,
    )


@router.get("/admin/monitor")
async def monitor(session: DB, user: Admin):
    now = datetime.now(VN)
    return dict(as_of=now, **await operations_snapshot(session, now))


async def demand_summary(session: AsyncSession):
    votes = func.count(IdeaVote.user_id)
    public = CommunityIdea.status == "public"
    totals = (await session.execute(select(
        func.count(func.distinct(CommunityIdea.id)), votes, func.count(func.distinct(IdeaVote.user_id))
    ).select_from(CommunityIdea).outerjoin(IdeaVote).where(public))).one()
    ranking = await session.execute(select(CommunityIdea.title, votes)
        .outerjoin(IdeaVote).where(public).group_by(CommunityIdea.id, CommunityIdea.title)
        .having(votes > 0).order_by(votes.desc(), CommunityIdea.id).limit(5))
    return dict(ideas=totals[0], votes=totals[1], voters=totals[2],
                top=[dict(title=title, votes=count) for title, count in ranking])


@router.get("/admin/overview")
async def overview(session: DB, user: Admin, days: int = Query(7)):
    if days not in (7, 30):
        raise HTTPException(422, "Chọn 7 hoặc 30 ngày.")
    now = datetime.now(VN)
    first = now.date() - timedelta(days=days - 1)
    start = datetime.combine(first, datetime.min.time(), tzinfo=VN).astimezone(timezone.utc)
    previous_start = start - timedelta(days=days)
    daily = {(first + timedelta(days=i)).isoformat(): 0 for i in range(days)}
    revenue, sales, customers = daily.copy(), daily.copy(), daily.copy()
    previous = dict(views=0, revenue_vnd=0, sales=0, new=0)
    pages = {}
    rows = await session.scalars(select(DailyPageView).where(
        DailyPageView.day.between(previous_start.astimezone(VN).date(), now.date())))
    for row in rows:
        if row.day < first:
            previous["views"] += row.views
        else:
            daily[row.day.isoformat()] += row.views
            pages[row.page] = pages.get(row.page, 0) + row.views
    total, active = (await session.execute(select(
        func.count(), func.count().filter(User.last_session_at >= start, User.is_active.is_(True)),
    ).select_from(User).where(User.role == "customer"))).one()
    day = report_day(session, User.created_at)
    new_rows = await session.execute(select(day, func.count()).where(
        User.role == "customer", User.created_at.between(previous_start, now.astimezone(timezone.utc))
    ).group_by(day))
    for key, count in new_rows:
        if str(key) in daily:
            customers[str(key)] = count
        else:
            previous["new"] += count
    day = report_day(session, Order.created_at)
    order_rows = await session.execute(select(day, func.count(), func.sum(Order.amount_vnd)).where(
        Order.created_at.between(previous_start, now.astimezone(timezone.utc)), Order.status == "COMPLETED"
    ).group_by(day))
    for key, count, amount in order_rows:
        if str(key) in daily:
            sales[str(key)] = count
            revenue[str(key)] = int(amount)
        else:
            previous["sales"] += count
            previous["revenue_vnd"] += int(amount)
    return dict(
        as_of=now, first_view_at=utc(await session.scalar(select(func.min(DailyPageView.first_at)))),
        daily=daily, pages=pages, views=sum(daily.values()), customers=total, new=sum(customers.values()), active=active,
        sales=sum(sales.values()), revenue_vnd=sum(revenue.values()), previous=previous,
        series=dict(revenue_vnd=revenue, sales=sales, new=customers),
        demand=await demand_summary(session),
        pending=await session.scalar(select(func.count(CommunityIdea.id)).where(CommunityIdea.status == "pending")),
        confirmed=await session.scalar(select(func.count(Subscriber.id)).where(Subscriber.confirmed_at.is_not(None))),
        **await operations_snapshot(session, now),
    )


class SubscriberSearch(BaseModel):
    email: str = ""
    status: Literal["all", "waiting", "confirmed", "expired"] = "all"
    offset: int = 0
    model_config = ConfigDict(str_max_length=255, str_strip_whitespace=True)


@router.post("/admin/subscribers/search")
async def subscribers(body: SubscriberSearch, session: DB, user: Admin):
    if body.offset < 0 or body.offset > 10_000_000:
        raise HTTPException(422, "Trang không hợp lệ.")
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    query = select(Subscriber)
    if body.email:
        query = query.where(func.lower(Subscriber.email).contains(body.email.lower(), autoescape=True))
    counts = (await session.execute(query.with_only_columns(
        func.count(Subscriber.id).filter(Subscriber.confirmed_at.is_not(None)).label("confirmed"),
        func.count(Subscriber.id).filter(Subscriber.confirmed_at.is_(None), Subscriber.requested_at >= cutoff).label("waiting"),
        func.count(Subscriber.id).filter(Subscriber.confirmed_at.is_(None), Subscriber.requested_at < cutoff).label("expired"),
    ))).mappings().one()
    if body.status == "confirmed":
        query = query.where(Subscriber.confirmed_at.is_not(None))
    elif body.status != "all":
        query = query.where(Subscriber.confirmed_at.is_(None),
                            Subscriber.requested_at < cutoff if body.status == "expired" else Subscriber.requested_at >= cutoff)
    count = sum(counts.values()) if body.status == "all" else counts[body.status]
    rows = await session.scalars(query.order_by(Subscriber.requested_at.desc(), Subscriber.id)
                                 .offset(body.offset).limit(PAGE_SIZE))
    return dict(total=count, counts=dict(counts), items=[dict(id=row.id, email=row.email, requested=utc(row.requested_at),
        confirmed=utc(row.confirmed_at), expired=not row.confirmed_at and utc(row.requested_at) < cutoff)
        for row in rows])


@router.delete("/admin/subscribers/{subscriber_id}")
async def remove_subscriber(subscriber_id: UUID, session: DB, user: Admin):
    key = await session.scalar(delete(Subscriber).where(Subscriber.id == subscriber_id).returning(Subscriber.id))
    if not key:
        raise HTTPException(404, "Địa chỉ đã rời danh sách.")
    audit(session, user, "subscriber.remove", key, "Hủy nhận tin")
    await session.commit()
    return {"removed": True}


@router.get("/admin/audit")
async def audit_feed(session: DB, user: Admin, days: int = Query(0, ge=0, le=365),
                     action: str = Query("", max_length=64),
                     offset: int = Query(0, ge=0, le=10_000_000)):
    query = select(AuditLog, User.email).join(User, User.id == AuditLog.actor_id)
    if days:
        since = datetime.now(VN).date() - timedelta(days=days - 1)
        query = query.where(AuditLog.created_at >= datetime.combine(
            since, datetime.min.time(), tzinfo=VN).astimezone(timezone.utc))
    if action:
        query = query.where(AuditLog.action == action)
    rows = (await session.execute(query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                                 .offset(offset).limit(PAGE_SIZE + 1))).all()
    actions = await session.scalars(select(AuditLog.action).distinct().order_by(AuditLog.action))
    return dict(actions=list(actions), more=len(rows) > PAGE_SIZE,
                items=[dict(id=row.id, actor=email, action=row.action, target=row.target_id,
                            at=utc(row.created_at)) for row, email in rows[:PAGE_SIZE]])
