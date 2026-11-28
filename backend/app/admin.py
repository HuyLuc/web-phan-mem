import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user
from .db import get_session
from .email_service import email_service
from .enums import LicenseStatus, OrderStatus, OrderType, RefundMethod, TransactionType
from .models import (
    DepositOrder,
    License,
    LicenseActivation,
    Order,
    Product,
    ProductPlan,
    User,
    Wallet,
    WalletTransaction,
    WebhookLog,
)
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


class SettingValue(BaseModel):
    value: Any


class ManualCreditRequest(BaseModel):
    user_email: EmailStr
    amount_vnd: int = Field(gt=0, le=10**9)
    admin_note: str = Field(min_length=3, max_length=500)


class RefundRequest(BaseModel):
    refund_method: Literal["WALLET", "BANK", "BANK_TRANSFER"]
    refund_reason: str = Field(min_length=3, max_length=1000)
    admin_note: str | None = Field(default=None, max_length=1000)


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


@router.get("/settings")
async def list_settings():
    return await settings_service.all()


@router.put("/settings/{key}")
async def update_setting(
    key: str,
    body: SettingValue,
    user: User = Depends(admin_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        await settings_service.write(session, key, body.value, updated_by=user.id)
    except ValueError as err:
        raise HTTPException(400, str(err))
    return {"key": key, "value": body.value}


@router.get("/webhooks")
async def list_webhooks(
    session: AsyncSession = Depends(get_session),
    provider: str | None = None,
    match_status: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    query = select(WebhookLog)
    if provider:
        query = query.where(WebhookLog.provider == provider)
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


# =========================================================================
# PHASE 3: QUẢN LÝ ĐƠN HÀNG, HOÀN TIỀN NGUYÊN TỬ, XUẤT CSV & BÁO CÁO DOANH THU
# =========================================================================


@router.get("/orders")
async def list_all_orders(
    session: AsyncSession = Depends(get_session),
    status: str | None = None,
    order_type: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    """Lấy danh sách tất cả các đơn hàng cho Admin quản trị."""
    query = (
        select(Order, User.email, Product.name, ProductPlan.name, License.license_key)
        .join(User, Order.user_id == User.id)
        .join(Product, Order.product_id == Product.id)
        .join(ProductPlan, Order.plan_id == ProductPlan.id)
        .outerjoin(License, Order.target_license_id == License.id)
    )
    if status:
        query = query.where(Order.status == status)
    if order_type:
        query = query.where(Order.order_type == order_type)

    query = query.order_by(Order.created_at.desc()).offset(offset).limit(limit)
    records = await session.execute(query)

    items = []
    for order, user_email, prod_name, plan_name, lic_key in records.all():
        items.append({
            "id": order.id,
            "order_code": order.order_code,
            "user_email": user_email,
            "product_name": prod_name,
            "plan_name": plan_name,
            "order_type": order.order_type,
            "amount_vnd": order.amount_vnd,
            "status": order.status,
            "license_key": lic_key,
            "refund_method": order.refund_method,
            "refund_reason": order.refund_reason,
            "refunded_at": order.refunded_at,
            "created_at": order.created_at,
        })
    return items


@router.post("/orders/{order_id}/refund")
async def refund_order(
    order_id: UUID,
    body: RefundRequest,
    user: User = Depends(admin_user),
    session: AsyncSession = Depends(get_session),
):
    """
    Thực hiện hoàn tiền nguyên tử cho một đơn hàng đã mua:
    1. Kiểm tra đơn hàng hợp lệ (COMPLETED).
    2. Nếu refund_method == WALLET: khóa ví khách hàng và hoàn lại số tiền.
    3. Đánh dấu đơn hàng là REFUNDED kèm lý do và người thực hiện.
    4. Tự động thu hồi (REVOKE) License Key tương ứng và hủy kích hoạt các thiết bị đang active.
    """
    order = await session.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Không tìm thấy đơn hàng.")

    if order.status != OrderStatus.COMPLETED.value:
        raise HTTPException(400, f"Đơn hàng đang ở trạng thái '{order.status}', không thể hoàn tiền.")

    now = datetime.now(timezone.utc)
    is_wallet = body.refund_method == "WALLET"
    method_val = RefundMethod.WALLET.value if is_wallet else RefundMethod.BANK_TRANSFER.value

    # 1. Nếu hoàn về ví, cộng lại tiền vào ví khách hàng
    if is_wallet:
        wallet = await session.scalar(
            select(Wallet).where(Wallet.user_id == order.user_id).with_for_update()
        )
        if not wallet:
            wallet = Wallet(user_id=order.user_id, balance_vnd=0)
            session.add(wallet)
            await session.flush()

        balance_before = wallet.balance_vnd
        wallet.balance_vnd += order.amount_vnd
        balance_after = wallet.balance_vnd

        tx = WalletTransaction(
            user_id=order.user_id,
            tx_type=TransactionType.REFUND_TO_WALLET.value,
            amount_vnd=order.amount_vnd,
            balance_before_vnd=balance_before,
            balance_after_vnd=balance_after,
            reference_id=order.id,
            tag=f"Hoàn tiền: {order.order_code}",
            performed_by=user.id,
            admin_note=f"[Hoàn tiền] {body.refund_reason}",
        )
        session.add(tx)

    # 2. Cập nhật thông tin đơn hàng
    order.status = OrderStatus.REFUNDED.value
    order.refund_method = method_val
    order.refund_reason = body.refund_reason
    order.refunded_at = now
    order.performed_by = user.id
    order.admin_note = body.admin_note

    # 3. Thu hồi License Key nếu có
    if order.target_license_id:
        license_record = await session.get(License, order.target_license_id)
        if license_record:
            license_record.status = LicenseStatus.REVOKED.value
            license_record.performed_by = user.id
            license_record.admin_note = f"Thu hồi do hoàn tiền đơn hàng {order.order_code}: {body.refund_reason}"

            # Hủy kích hoạt tất cả các máy đang gắn với key này
            active_devices = await session.scalars(
                select(LicenseActivation).where(
                    LicenseActivation.license_id == license_record.id,
                    LicenseActivation.revoked_at.is_(None),
                )
            )
            for device in active_devices:
                device.revoked_at = now

    await session.commit()

    return {
        "ok": True,
        "order_id": order.id,
        "order_code": order.order_code,
        "refund_method": body.refund_method,
        "amount_vnd": order.amount_vnd,
        "status": order.status,
    }


@router.get("/reports/orders/export-csv")
async def export_orders_csv(
    session: AsyncSession = Depends(get_session),
):
    """Xuất toàn bộ danh sách đơn hàng ra định dạng file CSV."""
    query = (
        select(Order, User.email, Product.name, ProductPlan.name)
        .join(User, Order.user_id == User.id)
        .join(Product, Order.product_id == Product.id)
        .join(ProductPlan, Order.plan_id == ProductPlan.id)
        .order_by(Order.created_at.desc())
    )
    records = await session.execute(query)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Mã đơn hàng",
        "Email khách hàng",
        "Tên sản phẩm",
        "Gói bản quyền",
        "Loại đơn",
        "Số tiền (VNĐ)",
        "Trạng thái",
        "Hình thức hoàn",
        "Lý do hoàn",
        "Thời gian tạo",
    ])

    for order, email, prod_name, plan_name in records.all():
        writer.writerow([
            order.order_code,
            email,
            prod_name,
            plan_name,
            order.order_type,
            order.amount_vnd,
            order.status,
            order.refund_method or "",
            order.refund_reason or "",
            order.created_at.strftime("%Y-%m-%d %H:%M:%S") if order.created_at else "",
        ])

    csv_data = output.getvalue().encode("utf-8-sig")
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=bao_cao_don_hang.csv"},
    )


@router.get("/reports/revenue")
async def get_revenue_report(session: AsyncSession = Depends(get_session)):
    """Thống kê tổng quan doanh thu và tỷ lệ giao dịch."""
    # Tổng tiền đơn hoàn tất
    completed_revenue = await session.scalar(
        select(func.coalesce(func.sum(Order.amount_vnd), 0)).where(
            Order.status == OrderStatus.COMPLETED.value
        )
    )
    # Tổng tiền đơn đã hoàn lại
    refunded_amount = await session.scalar(
        select(func.coalesce(func.sum(Order.amount_vnd), 0)).where(
            Order.status == OrderStatus.REFUNDED.value
        )
    )
    # Tổng số đơn hàng
    total_orders = await session.scalar(select(func.count(Order.id))) or 0
    # Số đơn hoàn tất
    completed_count = await session.scalar(
        select(func.count(Order.id)).where(Order.status == OrderStatus.COMPLETED.value)
    ) or 0
    # Số đơn hoàn tiền
    refunded_count = await session.scalar(
        select(func.count(Order.id)).where(Order.status == OrderStatus.REFUNDED.value)
    ) or 0

    return {
        "completed_revenue_vnd": completed_revenue,
        "refunded_amount_vnd": refunded_amount,
        "net_revenue_vnd": completed_revenue - refunded_amount,
        "total_orders": total_orders,
        "completed_count": completed_count,
        "refunded_count": refunded_count,
    }


@router.post("/cron/check-expiring-licenses")
async def check_expiring_licenses(session: AsyncSession = Depends(get_session)):
    """
    Cronjob quét và gửi email nhắc nhở gia hạn trước 5 ngày và 1 ngày cho các License Key sắp hết hạn.
    """
    now = datetime.now(timezone.utc)
    in_5_days = now + timedelta(days=5)
    in_1_day = now + timedelta(days=1)

    # Lấy các license ACTIVE có expires_at trong vòng 5 ngày tới
    stmt = (
        select(License, User.email, Product.name)
        .join(User, License.user_id == User.id)
        .join(Product, License.product_id == Product.id)
        .where(
            License.status == LicenseStatus.ACTIVE.value,
            License.expires_at.is_not(None),
            License.expires_at > now,
            License.expires_at <= in_5_days,
        )
    )
    results = await session.execute(stmt)

    reminded_count = 0
    for lic, user_email, prod_name in results.all():
        days_left = max(1, (lic.expires_at - now).days)
        if days_left in (1, 5):
            await email_service.send_renewal_reminder(
                to_email=user_email,
                product_name=prod_name,
                license_key=lic.license_key,
                days_left=days_left,
                expires_at=lic.expires_at,
            )
            reminded_count += 1

    return {"ok": True, "reminded_count": reminded_count}
