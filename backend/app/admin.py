from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user
from .db import get_session
from .enums import TransactionType
from .models import DepositOrder, Product, ProductPlan, User, Wallet, WalletTransaction, WebhookLog
from .settings_service import settings_service

router = APIRouter(prefix="/api/v1/admin", dependencies=[Depends(admin_user)], tags=["admin"])


class ProductFields(BaseModel):
    slug: str = Field(max_length=100, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str = Field(min_length=1, max_length=200)
    short_description: str = Field(max_length=2000)
    content_md: str = Field(max_length=100000)
    is_free: bool
    status: Literal["draft", "published", "archived"]


class PlanFields(BaseModel):
    code: str = Field(min_length=1, max_length=50, pattern=r"^[a-z0-9_-]+$")
    name: str = Field(min_length=1, max_length=100)
    price_vnd: int = Field(ge=0, le=10**12)
    duration_days: int | None = Field(default=None, gt=0, le=36500)
    max_devices: int = Field(ge=1, le=10000)
    is_active: bool


async def persist(session, record, fields):
    for key, value in fields.model_dump().items():
        setattr(record, key, value)
    session.add(record)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "Mã đã được sử dụng hoặc dữ liệu liên kết không hợp lệ.")
    return {"id": record.id, **fields.model_dump()}


async def existing(session, model, record_id):
    record = await session.get(model, record_id)
    if record is None:
        raise HTTPException(404, "Không tìm thấy bản ghi.")
    return record


@router.get("/products")
async def products(session: AsyncSession = Depends(get_session)):
    return (await session.scalars(select(Product).order_by(Product.name))).all()


@router.post("/products", status_code=201)
async def create_product(body: ProductFields, session: AsyncSession = Depends(get_session)):
    return await persist(session, Product(), body)


@router.put("/products/{product_id}")
async def update_product(product_id: UUID, body: ProductFields, session: AsyncSession = Depends(get_session)):
    return await persist(session, await existing(session, Product, product_id), body)


@router.get("/products/{product_id}/plans")
async def plans(product_id: UUID, session: AsyncSession = Depends(get_session)):
    query = select(ProductPlan).where(ProductPlan.product_id == product_id).order_by(ProductPlan.price_vnd)
    return (await session.scalars(query)).all()


@router.post("/products/{product_id}/plans", status_code=201)
async def create_plan(product_id: UUID, body: PlanFields, session: AsyncSession = Depends(get_session)):
    await existing(session, Product, product_id)
    return await persist(session, ProductPlan(product_id=product_id), body)


@router.put("/plans/{plan_id}")
async def update_plan(plan_id: UUID, body: PlanFields, session: AsyncSession = Depends(get_session)):
    return await persist(session, await existing(session, ProductPlan, plan_id), body)


class SettingValue(BaseModel):
    value: Any


@router.get("/settings")
async def settings(session: AsyncSession = Depends(get_session)):
    return await settings_service.read(session)


@router.put("/settings/{key}")
async def set_setting(key: str, body: SettingValue, user: User = Depends(admin_user),
                      session: AsyncSession = Depends(get_session)):
    try:
        await settings_service.write(session, key, body.value, updated_by=user.id)
    except ValueError:
        raise HTTPException(422, "Khóa hoặc giá trị cấu hình chưa hợp lệ.")
    return {"ok": True}


class ManualCreditRequest(BaseModel):
    user_email: EmailStr
    amount_vnd: int = Field(gt=0, le=10**9)
    admin_note: str = Field(min_length=3, max_length=1000)


@router.get("/deposits")
async def list_deposits(
    session: AsyncSession = Depends(get_session),
    status: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    query = select(DepositOrder)
    if status:
        query = query.where(DepositOrder.status == status)
    orders = await session.scalars(
        query.order_by(DepositOrder.created_at.desc(), DepositOrder.id).limit(limit).offset(offset)
    )
    return orders.all()


@router.get("/webhooks")
async def list_webhooks(
    session: AsyncSession = Depends(get_session),
    match_status: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    query = select(WebhookLog)
    if match_status:
        query = query.where(WebhookLog.match_status == match_status)
    logs = await session.scalars(
        query.order_by(WebhookLog.processed_at.desc(), WebhookLog.id).limit(limit).offset(offset)
    )
    return logs.all()


@router.post("/webhooks/{webhook_id}/manual-credit")
async def manual_credit_webhook(
    webhook_id: UUID,
    body: ManualCreditRequest,
    user: User = Depends(admin_user),
    session: AsyncSession = Depends(get_session),
):
    webhook_log = await session.get(WebhookLog, webhook_id)
    if webhook_log is None:
        raise HTTPException(404, "Không tìm thấy nhật ký webhook.")

    target_user = await session.scalar(select(User).where(User.email == body.user_email.lower()))
    if target_user is None:
        raise HTTPException(404, f"Không tìm thấy tài khoản với email {body.user_email}.")

    wallet = await session.scalar(
        select(Wallet).where(Wallet.user_id == target_user.id).with_for_update()
    )
    if wallet is None:
        wallet = Wallet(user_id=target_user.id, balance_vnd=0)
        session.add(wallet)
        await session.flush()

    balance_before = wallet.balance_vnd
    balance_after = balance_before + body.amount_vnd
    wallet.balance_vnd = balance_after

    tx = WalletTransaction(
        user_id=target_user.id,
        tx_type=TransactionType.ADMIN_ADJUST.value,
        amount_vnd=body.amount_vnd,
        balance_before_vnd=balance_before,
        balance_after_vnd=balance_after,
        external_tx_ref=f"MANUAL-{webhook_log.external_tx_ref}",
        tag="MANUAL_CREDIT",
        performed_by=user.id,
        admin_note=f"[Đối soát Webhook {webhook_id}] {body.admin_note}",
    )
    session.add(tx)
    webhook_log.error_message = f"Đã xử lý thủ công bởi Admin {user.email}: {body.admin_note}"
    await session.commit()

    return {
        "ok": True,
        "user_email": target_user.email,
        "amount_vnd": body.amount_vnd,
        "new_balance_vnd": balance_after,
    }
