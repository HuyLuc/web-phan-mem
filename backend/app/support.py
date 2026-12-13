from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit, UtcView
from .auth import current_user, admin_user
from .db import get_session
from .models import License, Order, SupportMessage, SupportTicket, User

router = APIRouter(prefix='/api/v1/support', tags=['support'])
admin_router = APIRouter(prefix='/api/v1/admin/support', dependencies=[Depends(admin_user)], tags=['admin-support'])


class MessageInput(BaseModel):
    body: str = Field(min_length=1, max_length=5000)

    @field_validator('body')
    @classmethod
    def meaningful(cls, value):
        if not value.strip():
            raise ValueError('Nội dung không được để trống.')
        return value.strip()


class TicketInput(MessageInput):
    subject: str = Field(min_length=3, max_length=200)
    order_id: UUID | None = None
    license_id: UUID | None = None

    @field_validator('subject')
    @classmethod
    def subject_not_blank(cls, value):
        if len(value.strip()) < 3:
            raise ValueError('Tiêu đề quá ngắn.')
        return value.strip()


class StatusInput(BaseModel):
    status: Literal['open', 'in_progress', 'resolved']


class TicketView(UtcView):
    id: UUID
    user_id: UUID
    subject: str
    status: str
    order_id: UUID | None
    license_id: UUID | None
    created_at: datetime
    updated_at: datetime


class MessageView(UtcView):
    id: UUID
    body: str
    is_staff: bool
    created_at: datetime


async def owned_ticket(session, ticket_id, user, *, staff=False):
    ticket = await session.get(SupportTicket, ticket_id, with_for_update=True)
    if not ticket or (not staff and ticket.user_id != user.id):
        raise HTTPException(404, 'Không tìm thấy yêu cầu hỗ trợ.')
    return ticket


async def ticket_list(session, user_id=None, status=None, offset=0):
    query = select(SupportTicket)
    if user_id:
        query = query.where(SupportTicket.user_id == user_id)
    if status:
        query = query.where(SupportTicket.status == status)
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    items = list(await session.scalars(query.order_by(SupportTicket.updated_at.desc(), SupportTicket.id).offset(offset).limit(20)))
    return {'items': [TicketView.model_validate(item) for item in items], 'total': total}


@router.get('/tickets')
async def my_tickets(user: User = Depends(current_user), session: AsyncSession = Depends(get_session), offset: int = Query(0, ge=0)):
    return await ticket_list(session, user.id, offset=offset)


@admin_router.get('/tickets')
async def all_tickets(status: Literal['open','in_progress','resolved'] | None = None, offset: int = Query(0, ge=0), session: AsyncSession = Depends(get_session)):
    return await ticket_list(session, status=status, offset=offset)


@router.post('/tickets', status_code=201)
async def create_ticket(body: TicketInput, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    await session.get(User, user.id, with_for_update=True)
    count = await session.scalar(select(func.count(SupportTicket.id)).where(SupportTicket.user_id == user.id, SupportTicket.created_at > datetime.now(timezone.utc) - timedelta(minutes=10)))
    if count >= 5:
        raise HTTPException(429, 'Bạn đã gửi nhiều yêu cầu. Vui lòng chờ 10 phút hoặc trả lời yêu cầu hiện có.')
    for model, record_id in ((Order, body.order_id), (License, body.license_id)):
        if record_id:
            record = await session.get(model, record_id)
            if not record or record.user_id != user.id:
                raise HTTPException(400, 'Đơn hàng hoặc bản quyền không thuộc tài khoản của bạn.')
    ticket = SupportTicket(user_id=user.id, subject=body.subject, order_id=body.order_id, license_id=body.license_id)
    session.add(ticket)
    await session.flush()
    session.add(SupportMessage(ticket_id=ticket.id, author_id=user.id, is_staff=False, body=body.body, created_at=datetime.now(timezone.utc)))
    await session.commit()
    return TicketView.model_validate(ticket)


async def conversation(ticket_id, user, session, staff, offset):
    ticket = await owned_ticket(session, ticket_id, user, staff=staff)
    total = await session.scalar(select(func.count(SupportMessage.id)).where(SupportMessage.ticket_id == ticket_id))
    messages = list(await session.scalars(select(SupportMessage).where(SupportMessage.ticket_id == ticket_id).order_by(SupportMessage.created_at, SupportMessage.id).offset(offset).limit(50)))
    return {'ticket': TicketView.model_validate(ticket), 'messages': [MessageView.model_validate(item) for item in messages], 'total': total}


@router.get('/tickets/{ticket_id}')
async def my_conversation(ticket_id: UUID, offset: int = Query(0, ge=0), user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    return await conversation(ticket_id, user, session, False, offset)


@admin_router.get('/tickets/{ticket_id}')
async def admin_conversation(ticket_id: UUID, offset: int = Query(0, ge=0), user: User = Depends(admin_user), session: AsyncSession = Depends(get_session)):
    return await conversation(ticket_id, user, session, True, offset)


async def reply(ticket_id, body, user, session, staff):
    ticket = await owned_ticket(session, ticket_id, user, staff=staff)
    count = await session.scalar(select(func.count(SupportMessage.id)).where(SupportMessage.author_id == user.id, SupportMessage.created_at > datetime.now(timezone.utc) - timedelta(minutes=1)))
    if count >= 20:
        raise HTTPException(429, 'Vui lòng chờ một phút trước khi gửi thêm tin nhắn.')
    message = SupportMessage(ticket_id=ticket.id, author_id=user.id, is_staff=staff, body=body.body, created_at=datetime.now(timezone.utc))
    session.add(message)
    ticket.status = 'in_progress' if staff else 'open'
    ticket.updated_at = datetime.now(timezone.utc)
    if staff:
        audit(session, user, 'support.reply', ticket.id, 'Phản hồi yêu cầu hỗ trợ')
        from .notifications import notify
        await session.flush()
        await notify(session,ticket.user_id,f'support:{message.id}','NOVIX đã trả lời yêu cầu hỗ trợ',
            f'Yêu cầu “{ticket.subject}” có phản hồi mới.', '/ho-tro')
    await session.commit()
    return MessageView.model_validate(message)


@router.post('/tickets/{ticket_id}/messages', status_code=201)
async def my_reply(ticket_id: UUID, body: MessageInput, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    return await reply(ticket_id, body, user, session, False)


@admin_router.post('/tickets/{ticket_id}/messages', status_code=201)
async def admin_reply(ticket_id: UUID, body: MessageInput, user: User = Depends(admin_user), session: AsyncSession = Depends(get_session)):
    return await reply(ticket_id, body, user, session, True)


@admin_router.patch('/tickets/{ticket_id}')
async def update_status(ticket_id: UUID, body: StatusInput, user: User = Depends(admin_user), session: AsyncSession = Depends(get_session)):
    ticket = await owned_ticket(session, ticket_id, user, staff=True)
    ticket.status = body.status
    ticket.updated_at = datetime.now(timezone.utc)
    audit(session, user, 'support.status', ticket.id, body.status)
    await session.commit()
    return TicketView.model_validate(ticket)
