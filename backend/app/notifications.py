from datetime import datetime, timedelta, timezone
from math import ceil
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select, update, or_
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import utc, UtcView
from .auth import current_user
from .db import get_session
from .models import License, Notification, Product, User
from .settings_service import settings_service

router = APIRouter(prefix='/api/v1/notifications', tags=['notifications'])


class NotificationView(UtcView):
    id: UUID
    title: str
    body: str
    href: str
    read_at: datetime | None
    created_at: datetime


async def notify(session, user_id, event_key, title, body, href='/tai-khoan'):
    """Insert inside the business transaction; the event key makes retries safe."""
    if not href.startswith('/') or href.startswith('//'):
        raise ValueError('Notification links must be local.')
    insert = pg_insert if session.get_bind().dialect.name == 'postgresql' else sqlite_insert
    await session.execute(insert(Notification).values(user_id=user_id,event_key=event_key,
        title=title[:160],body=body[:2000],href=href[:500]).on_conflict_do_nothing(index_elements=['user_id','event_key']))


async def notify_expiry(session, license_item, product_name, days):
    expiry = utc(license_item.expires_at)
    await notify(session,license_item.user_id,f'renewal:{license_item.id}:{expiry.isoformat()}:{days}',
        'Bản quyền sắp hết hạn',f'{product_name} sẽ hết hạn vào {expiry.strftime("%d/%m/%Y")}. Bạn có thể gia hạn trong thư viện.', '/tai-khoan?tab=licenses')


async def sync_expiry(session, user):
    now = datetime.now(timezone.utc)
    settings = await settings_service.read(session)
    days = settings.get('renewal_remind_days',[5,1])
    if not days:
        return
    rows = (await session.execute(select(License,Product.name).join(Product,Product.id==License.product_id).where(
        License.user_id==user.id,License.status=='active',License.expires_at>now,License.expires_at<=now+timedelta(days=max(days))))).all()
    for license_item, name in rows:
        days_left = ceil((utc(license_item.expires_at)-now).total_seconds()/86400)
        milestone = min(day for day in days if day>=days_left)
        await notify_expiry(session,license_item,name,milestone)


async def notify_release(session, release, product):
    if product.status != 'published':
        return
    owners = await session.scalars(select(License.user_id).where(License.product_id==product.id,
        License.status=='active',or_(License.expires_at.is_(None),License.expires_at>datetime.now(timezone.utc))).distinct())
    for user_id in owners:
        await notify(session,user_id,f'release:{release.id}','Có phiên bản phần mềm mới',
            f'{product.name} vừa có phiên bản {release.version}. Xem thông tin và tải bộ cài mới.',f'/san-pham/{product.slug}')


@router.get('')
async def inbox(response: Response, offset: int = Query(0,ge=0), unread_only: bool = False,
                user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    await sync_expiry(session,user)
    await session.commit()
    query = select(Notification).where(Notification.user_id==user.id)
    if unread_only:
        query = query.where(Notification.read_at.is_(None))
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    unread = await session.scalar(select(func.count(Notification.id)).where(Notification.user_id==user.id,Notification.read_at.is_(None)))
    items = list(await session.scalars(query.order_by(Notification.created_at.desc(),Notification.id).offset(offset).limit(20)))
    response.headers['Cache-Control']='no-store'
    return {'items':[NotificationView.model_validate(item) for item in items],'total':total,'unread_count':unread}


@router.post('/read-all')
async def read_all(user: User = Depends(current_user),session: AsyncSession = Depends(get_session)):
    await session.execute(update(Notification).where(Notification.user_id==user.id,Notification.read_at.is_(None)).values(read_at=datetime.now(timezone.utc)))
    await session.commit()
    return {'ok':True}


@router.post('/{notification_id}/read')
async def read_one(notification_id: UUID,user: User = Depends(current_user),session: AsyncSession = Depends(get_session)):
    item = await session.get(Notification,notification_id)
    if not item or item.user_id!=user.id:
        raise HTTPException(404,'Không tìm thấy thông báo.')
    if item.read_at is None:
        item.read_at=datetime.now(timezone.utc)
        await session.commit()
    return {'ok':True}
