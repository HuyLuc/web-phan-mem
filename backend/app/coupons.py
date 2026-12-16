"""Quản lý mã giảm giá (Coupons) cho Admin và Khách hàng."""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit
from .auth import admin_user, optional_current_user
from .db import get_session
from .enums import DiscountType
from .models import Coupon, Product, ProductPlan, User

coupons_router = APIRouter(tags=["coupons"])
DbSession = Annotated[AsyncSession, Depends(get_session)]


class CouponCreate(BaseModel):
    code: str = Field(min_length=2, max_length=50)
    discount_type: DiscountType
    discount_value: int = Field(gt=0)
    max_discount_vnd: int | None = Field(default=None, gt=0)
    min_order_amount_vnd: int = Field(default=0, ge=0)
    max_uses: int = Field(default=0, ge=0)
    expires_at: datetime | None = None
    is_active: bool = True
    product_id: UUID | None = None


class CouponUpdate(BaseModel):
    discount_value: int | None = Field(default=None, gt=0)
    max_discount_vnd: int | None = None
    min_order_amount_vnd: int | None = Field(default=None, ge=0)
    max_uses: int | None = Field(default=None, ge=0)
    expires_at: datetime | None = None
    is_active: bool | None = None


class CouponView(BaseModel):
    id: UUID
    code: str
    discount_type: str
    discount_value: int
    max_discount_vnd: int | None
    min_order_amount_vnd: int
    max_uses: int
    used_count: int
    expires_at: datetime | None
    is_active: bool
    product_id: UUID | None
    created_at: datetime


class ValidateCouponRequest(BaseModel):
    code: str = Field(min_length=1, max_length=50)
    plan_id: UUID


class ValidateCouponResponse(BaseModel):
    is_valid: bool
    discount_amount_vnd: int
    original_price_vnd: int
    final_price_vnd: int
    coupon_code: str
    message: str


def calculate_discount(coupon: Coupon, price_vnd: int) -> int:
    """Tính toán số tiền được giảm theo loại phần trăm hoặc số tiền cố định."""
    if coupon.discount_type == DiscountType.PERCENT.value:
        discount = int(price_vnd * coupon.discount_value / 100)
        if coupon.max_discount_vnd:
            discount = min(discount, coupon.max_discount_vnd)
    else:
        discount = min(coupon.discount_value, price_vnd)
    return max(0, discount)


# ==============================================================================
# ADMIN APIs
# ==============================================================================

@coupons_router.get("/api/v1/admin/coupons", response_model=list[CouponView])
async def list_admin_coupons(
    _admin: Annotated[User, Depends(admin_user)],
    session: DbSession,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    """Danh sách toàn bộ mã giảm giá cho Quản trị viên."""
    stmt = (
        select(Coupon)
        .order_by(Coupon.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    result = await session.execute(stmt)
    return result.scalars().all()


@coupons_router.post("/api/v1/admin/coupons", response_model=CouponView, status_code=status.HTTP_201_CREATED)
async def create_coupon(
    body: CouponCreate,
    _admin: Annotated[User, Depends(admin_user)],
    session: DbSession,
):
    """Tạo mã giảm giá mới."""
    clean_code = body.code.strip().upper()
    if body.discount_type == DiscountType.PERCENT and body.discount_value > 100:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Giảm giá theo phần trăm không thể vượt quá 100%.")

    if body.product_id:
        prod = await session.scalar(select(Product).where(Product.id == body.product_id))
        if not prod:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Sản phẩm được chọn không tồn tại.")

    coupon = Coupon(
        code=clean_code,
        discount_type=body.discount_type.value,
        discount_value=body.discount_value,
        max_discount_vnd=body.max_discount_vnd,
        min_order_amount_vnd=body.min_order_amount_vnd,
        max_uses=body.max_uses,
        expires_at=body.expires_at,
        is_active=body.is_active,
        product_id=body.product_id,
    )
    coupon.id = uuid4()
    audit(session, _admin, "coupon.create", coupon.id, "Tạo mã")
    session.add(coupon)
    try:
        await session.commit()
        await session.refresh(coupon)
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"Mã giảm giá '{clean_code}' đã tồn tại trong hệ thống.")

    return coupon


@coupons_router.patch("/api/v1/admin/coupons/{coupon_id}", response_model=CouponView)
async def update_coupon(
    coupon_id: UUID,
    body: CouponUpdate,
    _admin: Annotated[User, Depends(admin_user)],
    session: DbSession,
):
    """Cập nhật thông tin hoặc trạng thái mã giảm giá."""
    coupon = await session.scalar(select(Coupon).where(Coupon.id == coupon_id))
    if not coupon:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy mã giảm giá.")

    if body.discount_value is not None:
        if coupon.discount_type == DiscountType.PERCENT.value and body.discount_value > 100:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Phần trăm giảm giá không thể vượt quá 100%.")
        coupon.discount_value = body.discount_value

    if body.max_discount_vnd is not None:
        coupon.max_discount_vnd = body.max_discount_vnd
    if body.min_order_amount_vnd is not None:
        coupon.min_order_amount_vnd = body.min_order_amount_vnd
    if body.max_uses is not None:
        coupon.max_uses = body.max_uses
    if body.expires_at is not None:
        coupon.expires_at = body.expires_at
    if body.is_active is not None:
        coupon.is_active = body.is_active

    audit(session, _admin, "coupon.update", coupon.id, "Sửa mã")
    await session.commit()
    await session.refresh(coupon)
    return coupon


@coupons_router.delete("/api/v1/admin/coupons/{coupon_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_coupon(
    coupon_id: UUID,
    _admin: Annotated[User, Depends(admin_user)],
    session: DbSession,
):
    """Xóa mã giảm giá."""
    coupon = await session.scalar(select(Coupon).where(Coupon.id == coupon_id))
    if not coupon:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy mã giảm giá.")
    audit(session, _admin, "coupon.delete", coupon.id, "Xóa mã")
    await session.delete(coupon)
    await session.commit()


# ==============================================================================
# CUSTOMER / PUBLIC APIs
# ==============================================================================

@coupons_router.post("/api/v1/orders/validate-coupon", response_model=ValidateCouponResponse)
async def validate_coupon_endpoint(
    body: ValidateCouponRequest,
    session: DbSession,
):
    """Khách hàng kiểm tra tính hợp lệ và số tiền giảm giá trước khi thanh toán."""
    clean_code = body.code.strip().upper()
    plan = await session.scalar(select(ProductPlan).where(ProductPlan.id == body.plan_id))
    if not plan or not plan.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gói phần mềm không tồn tại.")

    now = datetime.now(timezone.utc)
    coupon = await session.scalar(select(Coupon).where(Coupon.code == clean_code))
    if not coupon:
        return ValidateCouponResponse(
            is_valid=False,
            discount_amount_vnd=0,
            original_price_vnd=plan.price_vnd,
            final_price_vnd=plan.price_vnd,
            coupon_code=clean_code,
            message="Mã giảm giá không tồn tại.",
        )

    if not coupon.is_active:
        return ValidateCouponResponse(
            is_valid=False,
            discount_amount_vnd=0,
            original_price_vnd=plan.price_vnd,
            final_price_vnd=plan.price_vnd,
            coupon_code=clean_code,
            message="Mã giảm giá này hiện đang tạm khóa.",
        )

    if coupon.expires_at and coupon.expires_at.astimezone(timezone.utc) < now:
        return ValidateCouponResponse(
            is_valid=False,
            discount_amount_vnd=0,
            original_price_vnd=plan.price_vnd,
            final_price_vnd=plan.price_vnd,
            coupon_code=clean_code,
            message="Mã giảm giá này đã hết hạn sử dụng.",
        )

    if coupon.max_uses > 0 and coupon.used_count >= coupon.max_uses:
        return ValidateCouponResponse(
            is_valid=False,
            discount_amount_vnd=0,
            original_price_vnd=plan.price_vnd,
            final_price_vnd=plan.price_vnd,
            coupon_code=clean_code,
            message="Mã giảm giá này đã hết lượt sử dụng.",
        )

    if coupon.product_id and coupon.product_id != plan.product_id:
        return ValidateCouponResponse(
            is_valid=False,
            discount_amount_vnd=0,
            original_price_vnd=plan.price_vnd,
            final_price_vnd=plan.price_vnd,
            coupon_code=clean_code,
            message="Mã giảm giá không áp dụng cho sản phẩm này.",
        )

    if plan.price_vnd < coupon.min_order_amount_vnd:
        return ValidateCouponResponse(
            is_valid=False,
            discount_amount_vnd=0,
            original_price_vnd=plan.price_vnd,
            final_price_vnd=plan.price_vnd,
            coupon_code=clean_code,
            message=f"Đơn hàng cần đạt tối thiểu {coupon.min_order_amount_vnd:,}đ để áp dụng mã này.",
        )

    discount = calculate_discount(coupon, plan.price_vnd)
    final_price = max(0, plan.price_vnd - discount)
    return ValidateCouponResponse(
        is_valid=True,
        discount_amount_vnd=discount,
        original_price_vnd=plan.price_vnd,
        final_price_vnd=final_price,
        coupon_code=clean_code,
        message=f"Áp dụng thành công! Giảm {discount:,}đ.",
    )
