"""Affiliate / Referral System APIs for Customers & Admins."""

from typing import Annotated
from uuid import UUID
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user, current_user
from .db import get_session
from .models import Order, ReferralCommission, User
from .settings_service import settings_service

affiliate_router = APIRouter(prefix="/api/v1/affiliate", tags=["affiliate"])
admin_affiliate_router = APIRouter(prefix="/api/v1/admin/affiliate", tags=["admin_affiliate"])
DbSession = Annotated[AsyncSession, Depends(get_session)]


class CommissionItemView(BaseModel):
    id: UUID
    order_id: UUID
    order_amount_vnd: int
    commission_rate_percent: int
    commission_amount_vnd: int
    status: str
    created_at: datetime
    referred_user_email: str | None = None


class CustomerAffiliateDashboard(BaseModel):
    referral_code: str
    referral_link_path: str
    is_enabled: bool
    commission_rate_percent: int
    total_referred_users: int
    total_commission_earned_vnd: int
    recent_commissions: list[CommissionItemView]


class AdminCommissionView(BaseModel):
    id: UUID
    referrer_id: UUID
    referrer_email: str
    referrer_name: str
    referred_user_id: UUID
    referred_user_email: str
    order_id: UUID
    order_amount_vnd: int
    commission_rate_percent: int
    commission_amount_vnd: int
    status: str
    created_at: datetime


class AdminAffiliateStats(BaseModel):
    total_commissions_paid_vnd: int
    total_referral_orders: int
    active_referrers_count: int
    current_commission_rate_percent: int
    is_enabled: bool


@affiliate_router.get("/me", response_model=CustomerAffiliateDashboard)
async def get_my_affiliate_dashboard(
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    settings = await settings_service.read(session)
    is_enabled = bool(settings.get("affiliate_enabled", True))
    rate_percent = int(settings.get("affiliate_commission_percent", 10))

    # Nếu user chưa có referral_code (ví dụ user cũ trước migration)
    if not user.referral_code:
        import secrets
        user.referral_code = secrets.token_hex(4).upper()
        session.add(user)
        await session.commit()
        await session.refresh(user)

    # Đếm số user đã đăng ký bằng mã của người này
    total_referred = await session.scalar(
        select(func.count(User.id)).where(User.referred_by_id == user.id)
    ) or 0

    # Tổng tiền hoa hồng đã nhận
    total_earned = await session.scalar(
        select(func.coalesce(func.sum(ReferralCommission.commission_amount_vnd), 0)).where(
            ReferralCommission.referrer_id == user.id,
            ReferralCommission.status == "PAID",
        )
    ) or 0

    # Lấy danh sách giao dịch hoa hồng gần nhất
    stmt = (
        select(ReferralCommission, User.email)
        .join(User, User.id == ReferralCommission.referred_user_id)
        .where(ReferralCommission.referrer_id == user.id)
        .order_by(ReferralCommission.created_at.desc())
        .limit(20)
    )
    results = (await session.execute(stmt)).all()
    recent = [
        CommissionItemView(
            id=comm.id,
            order_id=comm.order_id,
            order_amount_vnd=comm.order_amount_vnd,
            commission_rate_percent=comm.commission_rate_percent,
            commission_amount_vnd=comm.commission_amount_vnd,
            status=comm.status,
            created_at=comm.created_at,
            referred_user_email=email[:3] + "***@" + email.split("@")[-1] if email and "@" in email else email,
        )
        for comm, email in results
    ]

    return CustomerAffiliateDashboard(
        referral_code=user.referral_code,
        referral_link_path=f"/?ref={user.referral_code}",
        is_enabled=is_enabled,
        commission_rate_percent=rate_percent,
        total_referred_users=total_referred,
        total_commission_earned_vnd=total_earned,
        recent_commissions=recent,
    )


@admin_affiliate_router.get("/commissions", response_model=list[AdminCommissionView])
async def list_admin_commissions(
    _: Annotated[User, Depends(admin_user)],
    session: DbSession,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    referrer_alias = User
    # Join with User twice: for referrer and referred_user
    from sqlalchemy.orm import aliased
    Referrer = aliased(User)
    Referred = aliased(User)

    stmt = (
        select(ReferralCommission, Referrer, Referred)
        .join(Referrer, Referrer.id == ReferralCommission.referrer_id)
        .join(Referred, Referred.id == ReferralCommission.referred_user_id)
        .order_by(ReferralCommission.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    rows = (await session.execute(stmt)).all()

    return [
        AdminCommissionView(
            id=comm.id,
            referrer_id=referrer.id,
            referrer_email=referrer.email,
            referrer_name=referrer.full_name,
            referred_user_id=referred.id,
            referred_user_email=referred.email,
            order_id=comm.order_id,
            order_amount_vnd=comm.order_amount_vnd,
            commission_rate_percent=comm.commission_rate_percent,
            commission_amount_vnd=comm.commission_amount_vnd,
            status=comm.status,
            created_at=comm.created_at,
        )
        for comm, referrer, referred in rows
    ]


@admin_affiliate_router.get("/stats", response_model=AdminAffiliateStats)
async def get_admin_affiliate_stats(
    _: Annotated[User, Depends(admin_user)],
    session: DbSession,
):
    settings = await settings_service.read(session)
    is_enabled = bool(settings.get("affiliate_enabled", True))
    rate_percent = int(settings.get("affiliate_commission_percent", 10))

    total_paid = await session.scalar(
        select(func.coalesce(func.sum(ReferralCommission.commission_amount_vnd), 0)).where(
            ReferralCommission.status == "PAID"
        )
    ) or 0

    total_orders = await session.scalar(
        select(func.count(ReferralCommission.id))
    ) or 0

    active_referrers = await session.scalar(
        select(func.count(func.distinct(ReferralCommission.referrer_id)))
    ) or 0

    return AdminAffiliateStats(
        total_commissions_paid_vnd=total_paid,
        total_referral_orders=total_orders,
        active_referrers_count=active_referrers,
        current_commission_rate_percent=rate_percent,
        is_enabled=is_enabled,
    )
