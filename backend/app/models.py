from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Any
from uuid import UUID, uuid4
import unicodedata

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.enums import (
    DepositStatus,
    DiscountType,
    FileType,
    LicenseStatus,
    MatchStatus,
    OrderStatus,
    OrderType,
    ProductStatus,
    RefundMethod,
    ReportSource,
    ReportStatus,
    Role,
    TransactionType,
)


class Base(DeclarativeBase):
    metadata = sa.MetaData(
        naming_convention={
            "pk": "pk_%(table_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ix": "ix_%(table_name)s_%(column_0_name)s",
        }
    )


PrimaryId = Annotated[UUID, mapped_column(sa.Uuid(), primary_key=True, default=uuid4)]
Timestamp = Annotated[datetime, mapped_column(sa.DateTime(timezone=True))]
CreatedAt = Annotated[
    datetime, mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())
]
UpdatedAt = Annotated[
    datetime,
    mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now()
    ),
]
Money = Annotated[int, mapped_column(sa.BigInteger)]
JsonValue = sa.JSON().with_variant(JSONB(), "postgresql")


def allowed(column: str, values: type[StrEnum]) -> sa.CheckConstraint:
    options = ", ".join(f"'{value.value}'" for value in values)
    return sa.CheckConstraint(f"{column} IN ({options})", name=f"{column}_values")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (allowed("role", Role), sa.UniqueConstraint("referral_code"))

    id: Mapped[PrimaryId]
    email: Mapped[str] = mapped_column(sa.String(255), unique=True)
    password_hash: Mapped[str | None] = mapped_column(sa.String(255))
    last_session_at: Mapped[Timestamp | None]
    google_id: Mapped[str | None] = mapped_column(sa.String(255), unique=True)
    full_name: Mapped[str] = mapped_column(sa.String(150))
    role: Mapped[str] = mapped_column(sa.String(20), server_default=Role.CUSTOMER.value)
    is_active: Mapped[bool] = mapped_column(server_default=sa.true())
    auth_version: Mapped[int] = mapped_column(sa.Integer, default=0, server_default="0")
    referral_code: Mapped[str | None] = mapped_column(sa.String(32), index=True, nullable=True)
    referred_by_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("users.id"), nullable=True)
    created_at: Mapped[CreatedAt]


class DailyPageView(Base):
    __tablename__ = "daily_page_views"
    day: Mapped[date] = mapped_column(sa.Date, primary_key=True)
    page: Mapped[str] = mapped_column(sa.String(24), primary_key=True)
    views: Mapped[int] = mapped_column(sa.BigInteger)
    first_at: Mapped[Timestamp]


class RefreshSession(Base):
    __tablename__ = "refresh_sessions"

    token_hash: Mapped[str] = mapped_column(sa.String(64), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(
        sa.ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    expires_at: Mapped[Timestamp] = mapped_column(index=True)


class PasswordReset(Base):
    __tablename__ = "password_resets"
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    token_hash: Mapped[str] = mapped_column(sa.String(64), unique=True)
    expires_at: Mapped[Timestamp]
    requested_at: Mapped[Timestamp]


class Notification(Base):
    __tablename__ = 'notifications'
    __table_args__ = (sa.UniqueConstraint('user_id','event_key'),)
    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey('users.id', ondelete='CASCADE'), index=True)
    event_key: Mapped[str] = mapped_column(sa.String(180))
    title: Mapped[str] = mapped_column(sa.String(160))
    body: Mapped[str] = mapped_column(sa.Text)
    href: Mapped[str] = mapped_column(sa.String(500))
    read_at: Mapped[Timestamp | None]
    created_at: Mapped[CreatedAt]


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(sa.String(100), primary_key=True)
    value: Mapped[Any] = mapped_column(JsonValue, nullable=False)
    description: Mapped[str] = mapped_column(sa.Text)
    updated_by: Mapped[UUID | None] = mapped_column(sa.ForeignKey("users.id"))
    updated_at: Mapped[UpdatedAt]


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    __table_args__ = (sa.CheckConstraint("status IN ('open','in_progress','resolved')", name="status_values"),)
    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    subject: Mapped[str] = mapped_column(sa.String(200))
    status: Mapped[str] = mapped_column(sa.String(20), default="open", server_default="open")
    order_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("orders.id"))
    license_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("licenses.id"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class SupportMessage(Base):
    __tablename__ = "support_messages"
    id: Mapped[PrimaryId]
    ticket_id: Mapped[UUID] = mapped_column(sa.ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    is_staff: Mapped[bool] = mapped_column(default=False)
    body: Mapped[str] = mapped_column(sa.Text)
    created_at: Mapped[CreatedAt]


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (allowed("status", ProductStatus),)

    id: Mapped[PrimaryId]
    slug: Mapped[str] = mapped_column(sa.String(100), unique=True)
    name: Mapped[str] = mapped_column(sa.String(200))
    short_description: Mapped[str] = mapped_column(sa.Text)
    content_md: Mapped[str] = mapped_column(sa.Text)
    is_free: Mapped[bool]
    category: Mapped[str | None] = mapped_column(sa.String(32))
    supports_windows: Mapped[bool] = mapped_column(default=False, server_default=sa.false())
    supports_macos: Mapped[bool] = mapped_column(default=False, server_default=sa.false())
    supports_linux: Mapped[bool] = mapped_column(default=False, server_default=sa.false())
    search_text: Mapped[str] = mapped_column(sa.Text, default="", server_default="")
    status: Mapped[str] = mapped_column(
        sa.String(20), server_default=ProductStatus.DRAFT.value
    )
    created_at: Mapped[CreatedAt]


def normalize_search(value):
    return ''.join(c for c in unicodedata.normalize('NFD', value.casefold().replace('đ', 'd')) if not unicodedata.combining(c))


@sa.event.listens_for(Product, 'before_insert')
@sa.event.listens_for(Product, 'before_update')
def product_search_text(mapper, connection, product):
    product.search_text = normalize_search(product.name + ' ' + product.short_description)


class ProductPlan(Base):
    __tablename__ = "product_plans"
    __table_args__ = (
        sa.UniqueConstraint("product_id", "code"),
        sa.CheckConstraint("price_vnd >= 0", name="nonnegative_price"),
        sa.CheckConstraint("duration_days > 0", name="positive_duration"),
        sa.CheckConstraint("max_devices > 0", name="positive_device_limit"),
    )

    id: Mapped[PrimaryId]
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"))
    code: Mapped[str] = mapped_column(sa.String(50))
    name: Mapped[str] = mapped_column(sa.String(100))
    price_vnd: Mapped[Money]
    duration_days: Mapped[int | None]
    max_devices: Mapped[int]
    is_active: Mapped[bool] = mapped_column(server_default=sa.true())


class ProductReview(Base):
    __tablename__ = 'product_reviews'
    __table_args__ = (sa.UniqueConstraint('user_id','product_id'),
        sa.CheckConstraint('rating BETWEEN 1 AND 5',name='rating_range'),
        sa.CheckConstraint("status IN ('pending','approved','hidden')",name='status_values'))
    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey('users.id'),index=True)
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey('products.id'),index=True)
    rating: Mapped[int] = mapped_column(sa.Integer)
    body: Mapped[str] = mapped_column(sa.Text)
    status: Mapped[str] = mapped_column(sa.String(20),default='pending',server_default='pending')
    moderated_by: Mapped[UUID | None] = mapped_column(sa.ForeignKey('users.id'))
    moderation_note: Mapped[str | None] = mapped_column(sa.String(500))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class Release(Base):
    __tablename__ = "releases"
    __table_args__ = (sa.UniqueConstraint("product_id", "version"),)

    id: Mapped[PrimaryId]
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"))
    version: Mapped[str] = mapped_column(sa.String(64))
    changelog_md: Mapped[str] = mapped_column(sa.Text)
    is_published: Mapped[bool] = mapped_column(server_default=sa.false())
    published_at: Mapped[Timestamp | None]
    created_at: Mapped[CreatedAt]


class ReleaseAsset(Base):
    __tablename__ = "release_assets"
    __table_args__ = (
        allowed("file_type", FileType),
        sa.UniqueConstraint("release_id", "platform", "file_type"),
        sa.CheckConstraint("file_size_bytes >= 0", name="nonnegative_size"),
    )

    id: Mapped[PrimaryId]
    release_id: Mapped[UUID] = mapped_column(sa.ForeignKey("releases.id"))
    platform: Mapped[str] = mapped_column(sa.String(64))
    file_type: Mapped[str] = mapped_column(sa.String(30))
    r2_object_key: Mapped[str] = mapped_column(sa.Text)
    file_size_bytes: Mapped[int] = mapped_column(sa.BigInteger)
    sha256_hash: Mapped[str] = mapped_column(sa.String(64))
    tauri_signature: Mapped[str | None] = mapped_column(sa.Text)
    created_at: Mapped[CreatedAt]


class Wallet(Base):
    __tablename__ = "wallets"
    __table_args__ = (
        sa.CheckConstraint("balance_vnd >= 0", name="nonnegative_balance"),
    )

    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), primary_key=True)
    balance_vnd: Mapped[Money] = mapped_column(server_default="0")
    updated_at: Mapped[UpdatedAt]


class DepositOrder(Base):
    __tablename__ = "deposit_orders"
    __table_args__ = (
        allowed("status", DepositStatus),
        sa.CheckConstraint("expected_amount_vnd > 0", name="positive_expected_amount"),
        sa.CheckConstraint("actual_amount_vnd > 0", name="positive_actual_amount"),
    )

    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    deposit_code: Mapped[str] = mapped_column(sa.String(30), unique=True)
    expected_amount_vnd: Mapped[Money]
    actual_amount_vnd: Mapped[Money | None]
    bonus_amount_vnd: Mapped[Money] = mapped_column(sa.BigInteger, default=0, server_default="0")
    status: Mapped[str] = mapped_column(
        sa.String(20), server_default=DepositStatus.PENDING.value
    )
    expires_at: Mapped[Timestamp]
    paid_at: Mapped[Timestamp | None]
    created_at: Mapped[CreatedAt]


class PayOSPayment(Base):
    __tablename__ = "payos_payments"
    deposit_id: Mapped[UUID] = mapped_column(sa.ForeignKey("deposit_orders.id"), primary_key=True)
    order_code: Mapped[int] = mapped_column(sa.BigInteger, unique=True)
    payment_link_id: Mapped[str | None] = mapped_column(sa.String(64), unique=True)
    checkout_url: Mapped[str | None] = mapped_column(sa.Text)
    qr_code: Mapped[str | None] = mapped_column(sa.Text)
    bank_bin: Mapped[str | None] = mapped_column(sa.String(20))
    account_number: Mapped[str | None] = mapped_column(sa.String(64))
    account_name: Mapped[str | None] = mapped_column(sa.String(200))
    description: Mapped[str | None] = mapped_column(sa.String(200))
    created_at: Mapped[CreatedAt]


class WalletTransaction(Base):
    __tablename__ = "wallet_transactions"
    __table_args__ = (
        allowed("tx_type", TransactionType),
        sa.CheckConstraint(
            "balance_before_vnd >= 0 AND balance_after_vnd >= 0",
            name="nonnegative_balances",
        ),
        sa.CheckConstraint(
            "balance_after_vnd = balance_before_vnd + amount_vnd", name="balanced_entry"
        ),
    )

    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    tx_type: Mapped[str] = mapped_column(sa.String(30))
    amount_vnd: Mapped[Money]
    balance_before_vnd: Mapped[Money]
    balance_after_vnd: Mapped[Money]
    reference_id: Mapped[UUID | None]
    external_tx_ref: Mapped[str | None] = mapped_column(sa.String(150), unique=True)
    tag: Mapped[str | None] = mapped_column(sa.String(30))
    performed_by: Mapped[UUID | None] = mapped_column(sa.ForeignKey("users.id"))
    admin_note: Mapped[str | None] = mapped_column(sa.Text)
    created_at: Mapped[CreatedAt]


class License(Base):
    __tablename__ = "licenses"
    __table_args__ = (
        allowed("status", LicenseStatus),
        sa.CheckConstraint("max_devices > 0", name="positive_device_limit"),
    )

    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"), index=True)
    plan_id: Mapped[UUID] = mapped_column(sa.ForeignKey("product_plans.id"), index=True)
    license_key: Mapped[str] = mapped_column(sa.String(64), unique=True)
    status: Mapped[str] = mapped_column(
        sa.String(20), server_default=LicenseStatus.ACTIVE.value
    )
    max_devices: Mapped[int]
    expires_at: Mapped[Timestamp | None]
    performed_by: Mapped[UUID | None] = mapped_column(sa.ForeignKey("users.id"))
    admin_note: Mapped[str | None] = mapped_column(sa.Text)
    created_at: Mapped[CreatedAt]


class Coupon(Base):
    __tablename__ = "coupons"
    __table_args__ = (
        sa.UniqueConstraint("code"),
        allowed("discount_type", DiscountType),
        sa.CheckConstraint("discount_value > 0", name="positive_discount_value"),
        sa.CheckConstraint("max_uses >= 0", name="nonnegative_max_uses"),
        sa.CheckConstraint("used_count >= 0", name="nonnegative_used_count"),
        sa.CheckConstraint("min_order_amount_vnd >= 0", name="nonnegative_min_order"),
    )

    id: Mapped[PrimaryId]
    code: Mapped[str] = mapped_column(sa.String(50), index=True)
    discount_type: Mapped[str] = mapped_column(sa.String(20))
    discount_value: Mapped[int] = mapped_column(sa.BigInteger)
    max_discount_vnd: Mapped[int | None] = mapped_column(sa.BigInteger, nullable=True)
    min_order_amount_vnd: Mapped[int] = mapped_column(sa.BigInteger, default=0, server_default="0")
    max_uses: Mapped[int] = mapped_column(sa.Integer, default=0, server_default="0")
    used_count: Mapped[int] = mapped_column(sa.Integer, default=0, server_default="0")
    expires_at: Mapped[Timestamp | None] = mapped_column(nullable=True)
    is_active: Mapped[bool] = mapped_column(sa.Boolean, default=True, server_default="true")
    product_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("products.id"), nullable=True)
    created_at: Mapped[CreatedAt]


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        allowed("order_type", OrderType),
        allowed("status", OrderStatus),
        allowed("refund_method", RefundMethod),
        sa.CheckConstraint("amount_vnd >= 0", name="nonnegative_amount"),
    )

    id: Mapped[PrimaryId]
    order_code: Mapped[str] = mapped_column(sa.String(30), unique=True)
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"), index=True)
    plan_id: Mapped[UUID] = mapped_column(sa.ForeignKey("product_plans.id"), index=True)
    order_type: Mapped[str] = mapped_column(sa.String(20))
    target_license_id: Mapped[UUID | None] = mapped_column(
        sa.ForeignKey("licenses.id"), index=True
    )
    coupon_id: Mapped[UUID | None] = mapped_column(
        sa.ForeignKey("coupons.id"), nullable=True, index=True
    )
    discount_amount_vnd: Mapped[int] = mapped_column(sa.BigInteger, default=0, server_default="0")
    original_amount_vnd: Mapped[int | None] = mapped_column(sa.BigInteger, nullable=True)
    amount_vnd: Mapped[Money]
    status: Mapped[str] = mapped_column(
        sa.String(20), server_default=OrderStatus.COMPLETED.value
    )
    refund_method: Mapped[str | None] = mapped_column(sa.String(20))
    refund_reason: Mapped[str | None] = mapped_column(sa.Text)
    refunded_at: Mapped[Timestamp | None]
    performed_by: Mapped[UUID | None] = mapped_column(sa.ForeignKey("users.id"))
    admin_note: Mapped[str | None] = mapped_column(sa.Text)
    created_at: Mapped[CreatedAt]


class LicenseActivation(Base):
    __tablename__ = "license_activations"
    __table_args__ = (
        sa.Index(
            "uq_license_activations_active_device",
            "license_id",
            "hwid",
            unique=True,
            postgresql_where=sa.text("revoked_at IS NULL"),
            sqlite_where=sa.text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[PrimaryId]
    license_id: Mapped[UUID] = mapped_column(sa.ForeignKey("licenses.id"), index=True)
    hwid: Mapped[str] = mapped_column(sa.String(128))
    device_name: Mapped[str] = mapped_column(sa.String(150))
    app_version: Mapped[str] = mapped_column(sa.String(30))
    activated_at: Mapped[CreatedAt]
    last_seen_at: Mapped[CreatedAt]
    revoked_at: Mapped[Timestamp | None]


class WebhookLog(Base):
    __tablename__ = "webhook_logs"
    __table_args__ = (allowed("match_status", MatchStatus),)

    id: Mapped[PrimaryId]
    provider: Mapped[str] = mapped_column(sa.String(30))
    external_tx_ref: Mapped[str] = mapped_column(sa.String(150), index=True)
    raw_payload: Mapped[dict] = mapped_column(JsonValue)
    match_status: Mapped[str] = mapped_column(sa.String(30))
    error_message: Mapped[str | None] = mapped_column(sa.Text)
    processed_at: Mapped[CreatedAt]


class ClientErrorReport(Base):
    __tablename__ = "client_error_reports"
    __table_args__ = (allowed("source", ReportSource), allowed("status", ReportStatus))

    id: Mapped[PrimaryId]
    trace_id: Mapped[str] = mapped_column(sa.String(32), unique=True)
    source: Mapped[str] = mapped_column(sa.String(20))
    user_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("users.id"), index=True)
    license_key: Mapped[str | None] = mapped_column(sa.String(64))
    app_version: Mapped[str | None] = mapped_column(sa.String(30))
    os_info: Mapped[str | None] = mapped_column(sa.String(100))
    error_summary: Mapped[str] = mapped_column(sa.Text)
    log_payload: Mapped[str] = mapped_column(sa.Text)
    status: Mapped[str] = mapped_column(
        sa.String(20), server_default=ReportStatus.OPEN.value
    )
    created_at: Mapped[CreatedAt]


class ApiRateBucket(Base):
    __tablename__ = "api_rate_buckets"
    key: Mapped[str] = mapped_column(sa.String(96), primary_key=True)
    window_start: Mapped[int] = mapped_column(sa.BigInteger)
    count: Mapped[int] = mapped_column(sa.Integer)
    expires_at: Mapped[int] = mapped_column(sa.BigInteger, index=True)


class ReferralCommission(Base):
    __tablename__ = "referral_commissions"

    id: Mapped[PrimaryId]
    referrer_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True, nullable=False)
    referred_user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True, nullable=False)
    order_id: Mapped[UUID] = mapped_column(sa.ForeignKey("orders.id"), unique=True, nullable=False)
    order_amount_vnd: Mapped[Money] = mapped_column(sa.BigInteger, nullable=False)
    commission_rate_percent: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    commission_amount_vnd: Mapped[Money] = mapped_column(sa.BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(sa.String(20), default="PAID", server_default="PAID")
    created_at: Mapped[CreatedAt]


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[PrimaryId]
    actor_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    action: Mapped[str] = mapped_column(sa.String(64))
    target_id: Mapped[UUID] = mapped_column(index=True)
    note: Mapped[str] = mapped_column(sa.Text)
    created_at: Mapped[CreatedAt]


class LicenseReminder(Base):
    __tablename__ = "license_reminders"
    __table_args__ = (
        sa.UniqueConstraint("license_id", "expires_at", "days_before"),
        sa.CheckConstraint("days_before > 0", name="positive_days_before"),
        sa.CheckConstraint("attempts >= 0", name="nonnegative_attempts"),
        sa.CheckConstraint("status IN ('sending', 'failed', 'sent')", name="status_values"),
    )
    id: Mapped[PrimaryId]
    license_id: Mapped[UUID] = mapped_column(sa.ForeignKey("licenses.id"), index=True)
    expires_at: Mapped[Timestamp]
    days_before: Mapped[int]
    status: Mapped[str] = mapped_column(sa.String(20))
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    claim_token: Mapped[UUID | None]
    lease_until: Mapped[Timestamp | None]
    sent_at: Mapped[Timestamp | None]
    last_error: Mapped[str | None] = mapped_column(sa.String(100))
    created_at: Mapped[CreatedAt]



class CommunityIdea(Base):
    __tablename__ = "community_ideas"
    id: Mapped[PrimaryId]
    title: Mapped[str] = mapped_column(sa.String(100))
    body: Mapped[str] = mapped_column(sa.String(1500))
    status: Mapped[str] = mapped_column(sa.String(16), default="pending")
    editorial: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[CreatedAt]


class IdeaVote(Base):
    __tablename__ = "idea_votes"
    idea_id: Mapped[UUID] = mapped_column(sa.ForeignKey("community_ideas.id"), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), primary_key=True)


class Subscriber(Base):
    __tablename__ = "subscribers"
    id: Mapped[PrimaryId]
    email: Mapped[str] = mapped_column(sa.String(255), unique=True)
    token_hash: Mapped[str | None] = mapped_column(sa.String(64), unique=True)
    requested_at: Mapped[Timestamp]
    confirmed_at: Mapped[Timestamp | None]


class ProductNotice(Base):
    __tablename__ = "product_notices"
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"), primary_key=True)
    subscriber_id: Mapped[UUID] = mapped_column(sa.ForeignKey("subscribers.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[CreatedAt]


class Favorite(Base):
    __tablename__ = "favorites"
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), primary_key=True)
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"), primary_key=True)
    created_at: Mapped[CreatedAt]


class ShopOffer(Base):
    __tablename__ = "shop_offers"
    id: Mapped[PrimaryId]
    kind: Mapped[str] = mapped_column(sa.String(10))
    title: Mapped[str] = mapped_column(sa.String(100))
    plan_id: Mapped[UUID] = mapped_column(sa.ForeignKey("product_plans.id"))
    second_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("product_plans.id"))
    percent: Mapped[int]
    days: Mapped[int]
    starts_at: Mapped[Timestamp]
    ends_at: Mapped[Timestamp]
    enabled: Mapped[bool]
    created_at: Mapped[CreatedAt]


class TrialClaim(Base):
    __tablename__ = "trial_claims"
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), primary_key=True)
    product_id: Mapped[UUID] = mapped_column(sa.ForeignKey("products.id"), primary_key=True)
    license_id: Mapped[UUID] = mapped_column(sa.ForeignKey("licenses.id"), unique=True)


class Purchase(Base):
    __tablename__ = "shop_purchases"
    id: Mapped[PrimaryId]
    user_id: Mapped[UUID] = mapped_column(sa.ForeignKey("users.id"), index=True)
    deposit_id: Mapped[UUID | None] = mapped_column(sa.ForeignKey("deposit_orders.id"), unique=True)
    request: Mapped[dict] = mapped_column(JsonValue)
    quote: Mapped[list] = mapped_column(JsonValue)
    status: Mapped[str] = mapped_column(sa.String(16))
    orders: Mapped[list] = mapped_column(JsonValue)
    created_at: Mapped[CreatedAt]
