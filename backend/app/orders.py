import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import current_user
from .db import get_session
from .email_service import email_service
from .enums import LicenseStatus, OrderStatus, OrderType, TransactionType
from .models import License, LicenseActivation, Order, Product, ProductPlan, User, Wallet, WalletTransaction

orders_router = APIRouter(prefix="/api/v1/orders", tags=["orders"])
licenses_router = APIRouter(prefix="/api/v1/licenses", tags=["licenses"])
DbSession = Annotated[AsyncSession, Depends(get_session)]

KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def generate_license_key(prefix: str = "ED25519") -> str:
    """Sinh chuỗi License Key 16 ký tự chia làm 4 khối."""
    parts = ["".join(secrets.choice(KEY_ALPHABET) for _ in range(4)) for _ in range(4)]
    return f"{prefix}-{'-'.join(parts)}"


class CheckoutRequest(BaseModel):
    plan_id: UUID
    order_type: Literal["NEW", "RENEWAL"] = "NEW"
    target_license_id: UUID | None = None


class OrderDetailView(BaseModel):
    id: UUID
    order_code: str
    product_id: UUID
    product_name: str
    plan_id: UUID
    plan_name: str
    order_type: str
    amount_vnd: int
    status: str
    license_key: str | None
    created_at: datetime


class LicenseView(BaseModel):
    id: UUID
    product_id: UUID
    product_name: str
    plan_id: UUID
    plan_name: str
    license_key: str
    status: str
    max_devices: int
    active_devices_count: int
    expires_at: datetime | None
    created_at: datetime


@orders_router.post("/checkout", response_model=OrderDetailView, status_code=status.HTTP_201_CREATED)
async def checkout(
    body: CheckoutRequest,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    """
    Thực hiện thanh toán đơn hàng mới hoặc gia hạn từ số dư ví khách hàng.
    Sử dụng FOR UPDATE để khóa dòng ví, bảo đảm tính nguyên tử và chống race condition.
    """
    # 1. Kiểm tra gói dịch vụ và sản phẩm
    plan = await session.scalar(select(ProductPlan).where(ProductPlan.id == body.plan_id))
    if not plan or not plan.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gói phần mềm không tồn tại hoặc đã ngưng phát hành.")

    product = await session.scalar(select(Product).where(Product.id == plan.product_id))
    if not product or product.status != "published":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Sản phẩm chưa được phát hành công khai.")

    now = datetime.now(timezone.utc)
    price = plan.price_vnd

    # 2. Khóa ví người dùng để kiểm tra và trừ tiền
    wallet = await session.scalar(
        select(Wallet).where(Wallet.user_id == user.id).with_for_update()
    )
    if not wallet:
        wallet = Wallet(user_id=user.id, balance_vnd=0)
        session.add(wallet)
        await session.flush()

    if wallet.balance_vnd < price:
        needed = price - wallet.balance_vnd
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "message": "Số dư ví không đủ để thanh toán gói phần mềm này.",
                "error_code": "INSUFFICIENT_BALANCE",
                "current_balance_vnd": wallet.balance_vnd,
                "needed_amount_vnd": needed,
                "plan_price_vnd": price,
            },
        )

    # 3. Trừ tiền ví và ghi nhận lịch sử biến động số dư
    balance_before = wallet.balance_vnd
    wallet.balance_vnd -= price
    balance_after = wallet.balance_vnd

    tx = WalletTransaction(
        user_id=user.id,
        tx_type=TransactionType.PURCHASE.value,
        amount_vnd=-price,
        balance_before_vnd=balance_before,
        balance_after_vnd=balance_after,
        tag=f"Mua: {product.name}",
    )
    session.add(tx)
    await session.flush()

    # 4. Xử lý tạo mới hoặc gia hạn License Key
    target_license: License | None = None
    if body.order_type == "RENEWAL":
        if not body.target_license_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cần cung cấp target_license_id để thực hiện gia hạn.")
        target_license = await session.scalar(
            select(License).where(License.id == body.target_license_id, License.user_id == user.id)
        )
        if not target_license:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy License Key cần gia hạn.")

        # Gia hạn cộng dồn thời hạn
        if plan.duration_days:
            curr_expire = ensure_utc(target_license.expires_at)
            base_time = curr_expire if (curr_expire and curr_expire > now) else now
            target_license.expires_at = base_time + timedelta(days=plan.duration_days)
        else:
            target_license.expires_at = None  # Gói trọn đời

        target_license.status = LicenseStatus.ACTIVE.value
        target_license.plan_id = plan.id
        target_license.max_devices = plan.max_devices
    else:
        # Tạo License mới
        expires_at = now + timedelta(days=plan.duration_days) if plan.duration_days else None
        target_license = License(
            user_id=user.id,
            product_id=product.id,
            plan_id=plan.id,
            license_key=generate_license_key(),
            status=LicenseStatus.ACTIVE.value,
            max_devices=plan.max_devices,
            expires_at=expires_at,
        )
        session.add(target_license)
        await session.flush()

    # 5. Tạo đơn hàng Order
    random_code = "".join(secrets.choice(KEY_ALPHABET) for _ in range(8))
    order = Order(
        order_code=f"ORD{random_code}",
        user_id=user.id,
        product_id=product.id,
        plan_id=plan.id,
        order_type=body.order_type,
        target_license_id=target_license.id,
        amount_vnd=price,
        status=OrderStatus.COMPLETED.value,
    )
    session.add(order)
    tx.reference_id = order.id
    await session.commit()
    await session.refresh(order)

    # 6. Gửi email xác nhận giao dịch (bất đồng bộ)
    try:
        await email_service.send_license_delivery(
            to_email=user.email,
            product_name=product.name,
            plan_name=plan.name,
            license_key=target_license.license_key,
            max_devices=target_license.max_devices,
            expires_at=target_license.expires_at,
        )
    except Exception:
        pass  # Không để lỗi email làm ngắt quãng phản hồi khách hàng

    return OrderDetailView(
        id=order.id,
        order_code=order.order_code,
        product_id=product.id,
        product_name=product.name,
        plan_id=plan.id,
        plan_name=plan.name,
        order_type=order.order_type,
        amount_vnd=order.amount_vnd,
        status=order.status,
        license_key=target_license.license_key,
        created_at=order.created_at,
    )


@orders_router.get("/my-orders", response_model=list[OrderDetailView])
async def list_my_orders(
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    """Lấy danh sách các đơn hàng đã đặt của người dùng hiện tại."""
    stmt = (
        select(Order, Product.name, ProductPlan.name, License.license_key)
        .join(Product, Order.product_id == Product.id)
        .join(ProductPlan, Order.plan_id == ProductPlan.id)
        .outerjoin(License, Order.target_license_id == License.id)
        .where(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    results = await session.execute(stmt)
    items = []
    for order, prod_name, plan_name, lic_key in results.all():
        items.append(
            OrderDetailView(
                id=order.id,
                order_code=order.order_code,
                product_id=order.product_id,
                product_name=prod_name,
                plan_id=order.plan_id,
                plan_name=plan_name,
                order_type=order.order_type,
                amount_vnd=order.amount_vnd,
                status=order.status,
                license_key=lic_key,
                created_at=order.created_at,
            )
        )
    return items


@licenses_router.get("/my-licenses", response_model=list[LicenseView])
async def list_my_licenses(
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    """Lấy danh sách bản quyền (License Keys) thuộc quyền sở hữu của người dùng hiện tại."""
    stmt = (
        select(License, Product.name, ProductPlan.name)
        .join(Product, License.product_id == Product.id)
        .join(ProductPlan, License.plan_id == ProductPlan.id)
        .where(License.user_id == user.id)
        .order_by(License.created_at.desc())
    )
    results = await session.execute(stmt)
    items = []
    for lic, prod_name, plan_name in results.all():
        # Đếm số thiết bị đang active (revoked_at IS NULL)
        device_count = await session.scalar(
            select(func.count(LicenseActivation.id)).where(
                LicenseActivation.license_id == lic.id,
                LicenseActivation.revoked_at.is_(None),
            )
        ) or 0
        items.append(
            LicenseView(
                id=lic.id,
                product_id=lic.product_id,
                product_name=prod_name,
                plan_id=lic.plan_id,
                plan_name=plan_name,
                license_key=lic.license_key,
                status=lic.status,
                max_devices=lic.max_devices,
                active_devices_count=device_count,
                expires_at=lic.expires_at,
                created_at=lic.created_at,
            )
        )
    return items
