import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import current_user
from .coupons import calculate_discount
from .db import get_session
from .installers import published_installers
from .email_service import email_service
from .enums import LicenseStatus, OrderStatus, OrderType, TransactionType
from .models import Coupon, License, LicenseActivation, Order, Product, ProductPlan, ReferralCommission, TrialClaim, User, Wallet, WalletTransaction
from .settings_service import settings_service
from .notifications import notify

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
    order_type: Literal["NEW", "RENEWAL", "UPGRADE"] = "NEW"
    target_license_id: UUID | None = None
    coupon_code: str | None = None


class OrderDetailView(BaseModel):
    id: UUID
    order_code: str
    product_id: UUID
    product_name: str
    plan_id: UUID
    plan_name: str
    order_type: str
    amount_vnd: int
    original_amount_vnd: int | None = None
    discount_amount_vnd: int = 0
    status: str
    license_key: str | None
    created_at: datetime


class LicenseView(BaseModel):
    is_trial: bool = False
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


class UpgradeOptionView(BaseModel):
    current_plan_id: UUID
    current_plan_name: str
    days_remaining: int
    credit_vnd: int
    target_plan_id: UUID
    target_plan_name: str
    target_plan_price_vnd: int
    target_plan_duration_days: int | None
    target_plan_max_devices: int
    amount_to_pay_vnd: int


async def paid_basis(session, license_item, price):
    # A discounted purchase cannot create more upgrade credit than the customer paid.
    paid = await session.scalar(select(Order.amount_vnd).where(
        Order.target_license_id == license_item.id, Order.status == "COMPLETED"
    ).order_by(Order.created_at.desc(), Order.id.desc()).limit(1))
    return min(paid, price) if paid is not None else price


@licenses_router.get("/{license_id}/upgrade-options", response_model=list[UpgradeOptionView])
async def get_upgrade_options(
    license_id: UUID,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    """
    Tính toán các gói nâng cấp khả dụng cho một License cụ thể,
    tự động quy đổi số ngày sử dụng còn lại của gói cũ thành số tiền khấu trừ.
    """
    license_item = await session.scalar(
        select(License).where(License.id == license_id, License.user_id == user.id)
    )
    if not license_item or license_item.status != LicenseStatus.ACTIVE.value:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bản quyền không hợp lệ hoặc đã bị khóa/hết hạn.")

    if await session.scalar(select(TrialClaim.license_id).where(TrialClaim.license_id == license_id)):
        return []
    curr_plan = await session.scalar(select(ProductPlan).where(ProductPlan.id == license_item.plan_id))
    if not curr_plan:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy gói dịch vụ hiện tại.")

    # Nếu gói hiện tại là vĩnh viễn (không giới hạn ngày), không thể nâng cấp tiếp
    if curr_plan.duration_days is None:
        return []

    now = datetime.now(timezone.utc)
    curr_expire = ensure_utc(license_item.expires_at)
    days_remaining = 0
    credit_vnd = 0

    if curr_expire and curr_expire > now and curr_plan.duration_days > 0:
        remaining_seconds = (curr_expire - now).total_seconds()
        days_remaining = max(0, int(remaining_seconds / 86400.0))
        # Khấu trừ tỷ lệ ngày còn lại
        ratio = max(0.0, min(1.0, remaining_seconds / (curr_plan.duration_days * 86400.0)))
        credit_vnd = int(await paid_basis(session, license_item, curr_plan.price_vnd) * ratio)

    # Lấy các gói khác của cùng sản phẩm
    other_plans = await session.scalars(
        select(ProductPlan).where(
            ProductPlan.product_id == license_item.product_id,
            ProductPlan.id != curr_plan.id,
            ProductPlan.is_active == True,
        ).order_by(ProductPlan.price_vnd.asc())
    )

    options: list[UpgradeOptionView] = []
    for target in other_plans.all():
        # Chỉ hiển thị các gói có giá trị bằng hoặc cao hơn, hoặc gói trọn đời
        if target.price_vnd < curr_plan.price_vnd and target.duration_days is not None:
            continue
        to_pay = max(0, target.price_vnd - credit_vnd)
        options.append(
            UpgradeOptionView(
                current_plan_id=curr_plan.id,
                current_plan_name=curr_plan.name,
                days_remaining=days_remaining,
                credit_vnd=credit_vnd,
                target_plan_id=target.id,
                target_plan_name=target.name,
                target_plan_price_vnd=target.price_vnd,
                target_plan_duration_days=target.duration_days,
                target_plan_max_devices=target.max_devices,
                amount_to_pay_vnd=to_pay,
            )
        )
    return options


@orders_router.post("/checkout", response_model=OrderDetailView, status_code=status.HTTP_201_CREATED)
async def checkout(
    body: CheckoutRequest,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    view, mail = await stage_checkout(body, user, session)
    await session.commit()
    await deliver(mail)
    return view


async def deliver(mail):
    try:
        await email_service.send_license_delivery(**mail)
    except Exception:
        pass


async def price_coupon(session, code, product_id, base_price, now):
    # 3. Xử lý Mã giảm giá (Coupon) nếu có
    coupon: Coupon | None = None
    coupon_discount = 0
    if code:
        clean_code = code.strip().upper()
        coupon = await session.scalar(
            select(Coupon).where(Coupon.code == clean_code).with_for_update()
        )
        if not coupon or not coupon.is_active:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mã giảm giá không hợp lệ hoặc đã bị khóa.")
        if coupon.expires_at and ensure_utc(coupon.expires_at) <= now:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mã giảm giá đã hết hạn sử dụng.")
        if coupon.max_uses > 0 and coupon.used_count >= coupon.max_uses:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mã giảm giá đã hết lượt sử dụng.")
        if coupon.product_id and coupon.product_id != product_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mã giảm giá không áp dụng cho sản phẩm này.")
        if base_price < coupon.min_order_amount_vnd:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Đơn hàng cần đạt tối thiểu {coupon.min_order_amount_vnd:,}đ để áp dụng mã giảm giá.",
            )
        coupon_discount = calculate_discount(coupon, base_price)
    return coupon, coupon_discount


async def stage_checkout(body, user, session, offer_discount=0):
    """Stage a single license and ledger entry. Only the caller can commit the entire basket."""
    if body.target_license_id and await session.scalar(select(TrialClaim.license_id).where(
            TrialClaim.license_id == body.target_license_id, TrialClaim.user_id == user.id)):
        raise HTTPException(409, "Hãy mua bản quyền mới khi kết thúc dùng thử.")
    # 1. Kiểm tra gói dịch vụ và sản phẩm
    plan = await session.scalar(select(ProductPlan).where(ProductPlan.id == body.plan_id))
    if not plan or not plan.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gói phần mềm không tồn tại hoặc đã ngưng phát hành.")

    product = await session.scalar(select(Product).where(Product.id == plan.product_id))
    if not product or product.status != "published":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Sản phẩm chưa được phát hành công khai.")

    now = datetime.now(timezone.utc)
    original_price = plan.price_vnd
    base_price = plan.price_vnd
    credit_from_upgrade = 0
    target_license: License | None = None

    # 2. Xử lý kịch bản Nâng cấp (UPGRADE)
    if body.order_type == "UPGRADE":
        if not body.target_license_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cần cung cấp target_license_id để nâng cấp gói.")
        target_license = await session.scalar(
            select(License).where(License.id == body.target_license_id, License.user_id == user.id).with_for_update()
        )
        if not target_license:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy License Key cần nâng cấp.")
        if target_license.status != LicenseStatus.ACTIVE.value:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Chỉ có thể nâng cấp License đang hoạt động.")
        if target_license.product_id != plan.product_id:
            raise HTTPException(400, "Gói nâng cấp phải thuộc cùng sản phẩm với License.")
        if target_license.plan_id == plan.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "License hiện tại đã thuộc gói này.")

        old_plan = await session.scalar(select(ProductPlan).where(ProductPlan.id == target_license.plan_id))
        if not old_plan or old_plan.duration_days is None:
            raise HTTPException(400, "Không thể nâng cấp gói vĩnh viễn.")
        if plan.price_vnd < old_plan.price_vnd and plan.duration_days is not None:
            raise HTTPException(400, "Gói được chọn không phải gói nâng cấp.")
        if old_plan and old_plan.duration_days and target_license.expires_at:
            curr_expire = ensure_utc(target_license.expires_at)
            if curr_expire and curr_expire > now:
                remaining_sec = (curr_expire - now).total_seconds()
                ratio = max(0.0, min(1.0, remaining_sec / (old_plan.duration_days * 86400.0)))
                credit_from_upgrade = int(await paid_basis(session, target_license, old_plan.price_vnd) * ratio)

        base_price = max(0, plan.price_vnd - credit_from_upgrade)

    elif body.order_type == "RENEWAL":
        if not body.target_license_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cần cung cấp target_license_id để thực hiện gia hạn.")
        target_license = await session.scalar(
            select(License).where(License.id == body.target_license_id, License.user_id == user.id).with_for_update()
        )
        if not target_license:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy License Key cần gia hạn.")
        if target_license.status == LicenseStatus.REVOKED.value:
            raise HTTPException(400, "Không thể gia hạn License đã bị thu hồi.")
        if target_license.product_id != plan.product_id:
            raise HTTPException(400, "Gói gia hạn phải thuộc cùng sản phẩm với License.")
        if target_license.expires_at is None:
            raise HTTPException(400, "License vĩnh viễn không cần gia hạn.")

    # Keep the selected release published until this order commits.
    installer = await session.scalar(published_installers(product.id).limit(1).with_for_update(read=True))
    if installer is None:
        raise HTTPException(409, "Chưa có bộ cài được phát hành. Ví của bạn chưa bị trừ tiền.")

    coupon, coupon_discount = await price_coupon(session, body.coupon_code, plan.product_id, base_price, now)
    if coupon:
        coupon.used_count += 1
    if offer_discount:
        if coupon or body.order_type != "NEW" or not 0 <= offer_discount < base_price:
            raise HTTPException(409, "Không thể kết hợp ưu đãi.")
        coupon_discount = offer_discount

    final_price = max(0, base_price - coupon_discount)
    total_discount = original_price - final_price

    # 4. Khóa ví người dùng để kiểm tra và trừ tiền
    wallet = await session.scalar(
        select(Wallet).where(Wallet.user_id == user.id).with_for_update()
    )
    if not wallet:
        wallet = Wallet(user_id=user.id, balance_vnd=0)
        session.add(wallet)
        await session.flush()

    if wallet.balance_vnd < final_price:
        needed = final_price - wallet.balance_vnd
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "message": "Số dư ví không đủ để thanh toán gói phần mềm này.",
                "error_code": "INSUFFICIENT_BALANCE",
                "current_balance_vnd": wallet.balance_vnd,
                "needed_amount_vnd": needed,
                "plan_price_vnd": final_price,
            },
        )

    # 5. Trừ tiền ví và ghi nhận lịch sử biến động số dư
    balance_before = wallet.balance_vnd
    wallet.balance_vnd -= final_price
    balance_after = wallet.balance_vnd

    tx_tag = f"Mua: {product.name}" if body.order_type == "NEW" else (
        f"Gia hạn: {product.name}" if body.order_type == "RENEWAL" else f"Nâng cấp: {product.name} ({plan.name})"
    )
    # 6. Cập nhật hoặc tạo License
    if body.order_type == "UPGRADE":
        assert target_license is not None
        target_license.plan_id = plan.id
        target_license.max_devices = plan.max_devices
        target_license.status = LicenseStatus.ACTIVE.value
        if plan.duration_days:
            target_license.expires_at = now + timedelta(days=plan.duration_days)
        else:
            target_license.expires_at = None

    elif body.order_type == "RENEWAL":
        assert target_license is not None
        if plan.duration_days:
            curr_expire = ensure_utc(target_license.expires_at)
            base_time = curr_expire if (curr_expire and curr_expire > now) else now
            target_license.expires_at = base_time + timedelta(days=plan.duration_days)
        else:
            target_license.expires_at = None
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

    # 7. Tạo đơn hàng Order
    random_code = "".join(secrets.choice(KEY_ALPHABET) for _ in range(8))
    order = Order(
        order_code=f"ORD{random_code}",
        user_id=user.id,
        product_id=product.id,
        plan_id=plan.id,
        order_type=body.order_type,
        target_license_id=target_license.id,
        coupon_id=coupon.id if coupon else None,
        discount_amount_vnd=total_discount,
        original_amount_vnd=original_price,
        amount_vnd=final_price,
        status=OrderStatus.COMPLETED.value,
    )
    session.add(order)
    await session.flush()
    # Ledger append-only: reference phải hoàn chỉnh ngay trong INSERT đầu tiên.
    session.add(WalletTransaction(
        user_id=user.id,
        tx_type=TransactionType.RENEWAL.value if body.order_type == "RENEWAL" else TransactionType.PURCHASE.value,
        amount_vnd=-final_price,
        balance_before_vnd=balance_before,
        balance_after_vnd=balance_after,
        reference_id=order.id,
        tag=body.order_type,
        admin_note=tx_tag,
    ))

    # 7.5 Trích hoa hồng cho người giới thiệu (Affiliate Referral)
    if user.referred_by_id and final_price > 0:
        settings = await settings_service.read(session)
        if settings.get("affiliate_enabled"):
            rate_percent = int(settings.get("affiliate_commission_percent") or 0)
            if rate_percent > 0:
                commission_vnd = int(final_price * rate_percent / 100)
                if commission_vnd > 0:
                    ref_wallet = await session.scalar(
                        select(Wallet).where(Wallet.user_id == user.referred_by_id).with_for_update()
                    )
                    if not ref_wallet:
                        ref_wallet = Wallet(user_id=user.referred_by_id, balance_vnd=0)
                        session.add(ref_wallet)
                        await session.flush()
                    ref_before = ref_wallet.balance_vnd
                    ref_after = ref_before + commission_vnd
                    ref_wallet.balance_vnd = ref_after

                    ref_tx = WalletTransaction(
                        user_id=user.referred_by_id,
                        tx_type=TransactionType.AFFILIATE_COMMISSION.value,
                        amount_vnd=commission_vnd,
                        balance_before_vnd=ref_before,
                        balance_after_vnd=ref_after,
                        reference_id=order.id,
                        tag="AFFILIATE",
                        admin_note=f"Hoa hồng {rate_percent}% từ đơn hàng {order.order_code} của khách {user.email}",
                    )
                    session.add(ref_tx)

                    comm = ReferralCommission(
                        referrer_id=user.referred_by_id,
                        referred_user_id=user.id,
                        order_id=order.id,
                        order_amount_vnd=final_price,
                        commission_rate_percent=rate_percent,
                        commission_amount_vnd=commission_vnd,
                        status="PAID",
                    )
                    session.add(comm)

    await notify(session,user.id,f'order:{order.id}','Đơn hàng đã hoàn tất',
        f'Đơn {order.order_code}: {product.name} · {plan.name}. Bản quyền đã được cập nhật trong thư viện.', '/tai-khoan?tab=orders')
    mail = dict(to_email=user.email, product_name=product.name, plan_name=plan.name,
                license_key=target_license.license_key, max_devices=target_license.max_devices,
                expires_at=target_license.expires_at)
    return OrderDetailView(
        id=order.id,
        order_code=order.order_code,
        product_id=product.id,
        product_name=product.name,
        plan_id=plan.id,
        plan_name=plan.name,
        order_type=order.order_type,
        amount_vnd=order.amount_vnd,
        original_amount_vnd=order.original_amount_vnd,
        discount_amount_vnd=order.discount_amount_vnd,
        status=order.status,
        license_key=target_license.license_key,
        created_at=order.created_at,
    ), mail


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
                original_amount_vnd=order.original_amount_vnd,
                discount_amount_vnd=order.discount_amount_vnd,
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
        select(License, Product.name, ProductPlan.name, TrialClaim.license_id)
        .outerjoin(TrialClaim, TrialClaim.license_id == License.id)
        .join(Product, License.product_id == Product.id)
        .join(ProductPlan, License.plan_id == ProductPlan.id)
        .where(License.user_id == user.id)
        .order_by(License.created_at.desc())
    )
    results = await session.execute(stmt)
    items = []
    for lic, prod_name, plan_name, trial_id in results.all():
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
                is_trial=trial_id is not None,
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
