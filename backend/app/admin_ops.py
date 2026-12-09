"""Admin license management, support lookup and financial exports."""
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit, date_filter, utc
from .auth import admin_user
from .db import get_session
from .models import ClientErrorReport, DepositOrder, License, LicenseActivation, Order, ProductPlan, Product, User, Wallet, WalletTransaction, WebhookLog
from .orders import generate_license_key

router = APIRouter(prefix="/api/v1/admin", tags=["admin"], dependencies=[Depends(admin_user)])


class Note(BaseModel):
    admin_note: str = Field(min_length=3, max_length=1000, pattern=r".*\S.*")


class ManualLicense(Note):
    user_email: EmailStr
    plan_id: UUID


class ExtendLicense(Note):
    days: int = Field(ge=1, le=36500)


def fields(record, *names):
    return {name: getattr(record, name) for name in names}


async def license_view(session, record):
    email = await session.scalar(select(User.email).where(User.id == record.user_id))
    return {**fields(record, "id", "user_id", "product_id", "plan_id", "license_key", "status", "max_devices", "expires_at", "performed_by", "admin_note"), "user_email": email}


async def locked_license(session, license_id):
    record = await session.get(License, license_id, with_for_update=True)
    if not record:
        raise HTTPException(404, "Không tìm thấy bản quyền.")
    return record


@router.get("/licenses")
async def list_licenses(session: AsyncSession = Depends(get_session), email: str | None = None,
        license_key: str | None = None, product_id: UUID | None = None, status: str | None = None,
        q: str | None = Query(default=None, max_length=254),
        limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    stmt = select(License).join(User, User.id == License.user_id).join(Product, Product.id == License.product_id)
    if q:
        stmt = stmt.where(or_(User.email.contains(q, autoescape=True), Product.name.contains(q, autoescape=True), License.license_key.contains(q, autoescape=True)))
    if email:
        stmt = stmt.where(User.email == email.lower())
    if license_key:
        stmt = stmt.where(License.license_key == license_key)
    if product_id:
        stmt = stmt.where(License.product_id == product_id)
    if status:
        stmt = stmt.where(License.status == status)
    records = (await session.scalars(stmt.order_by(License.created_at.desc(), License.id).offset(offset).limit(limit))).all()
    return [await license_view(session, record) for record in records]


class AdjustWallet(Note):
    user_email: EmailStr
    amount_vnd: int = Field(ge=-10**9, le=10**9, strict=True)


@router.post("/wallets/adjust")
async def adjust_wallet(body: AdjustWallet, session: AsyncSession = Depends(get_session), user: User = Depends(admin_user)):
    if not body.amount_vnd:
        raise HTTPException(422, "Số tiền điều chỉnh phải khác 0.")
    owner = await session.scalar(select(User).where(User.email == body.user_email.lower()))
    if not owner:
        raise HTTPException(404, "Không tìm thấy khách hàng.")
    wallet = await session.get(Wallet, owner.id, with_for_update=True)
    if not wallet:
        wallet = Wallet(user_id=owner.id, balance_vnd=0)
        session.add(wallet)
        await session.flush()
    if wallet.balance_vnd + body.amount_vnd < 0:
        raise HTTPException(400, "Điều chỉnh vượt số dư hiện tại.")
    before = wallet.balance_vnd
    wallet.balance_vnd += body.amount_vnd
    tx = WalletTransaction(user_id=owner.id, tx_type="ADMIN_ADJUST", amount_vnd=body.amount_vnd,
        balance_before_vnd=before, balance_after_vnd=wallet.balance_vnd,
        performed_by=user.id, tag="ADMIN_ADJUST", admin_note=body.admin_note)
    session.add(tx)
    await session.flush()
    audit(session, user, "wallet.adjust", tx.id, body.admin_note)
    await session.commit()
    return {"ok": True, "balance_vnd": wallet.balance_vnd, "transaction_id": tx.id}


@router.get("/dashboard")
async def dashboard(session: AsyncSession = Depends(get_session), from_date: datetime | None = None, to_date: datetime | None = None):
    async def total(model, column, *where):
        stmt = select(func.coalesce(func.sum(column), 0)).where(*where)
        return await session.scalar(date_filter(stmt, model.created_at, from_date, to_date))
    completed = await total(Order, Order.amount_vnd, Order.status == "COMPLETED")
    refunded = await total(Order, Order.amount_vnd, Order.status == "REFUNDED")
    # Deposits are counted from ledger: reused QR and assigned payments are also real receipts.
    receipts = await total(WalletTransaction, WalletTransaction.amount_vnd,
        or_(WalletTransaction.tx_type == "DEPOSIT", WalletTransaction.tag == "MANUAL_CREDIT"))
    return {"actual_deposits_vnd": receipts, "completed_revenue_vnd": completed,
        "refunded_amount_vnd": refunded, "net_revenue_vnd": completed,
        "total_orders": await session.scalar(date_filter(select(func.count(Order.id)), Order.created_at, from_date, to_date)),
        "active_licenses": await session.scalar(select(func.count(License.id)).where(License.status == "active", or_(License.expires_at.is_(None), License.expires_at > datetime.now(timezone.utc)))),
        "unmatched_webhooks": await session.scalar(select(func.count(WebhookLog.id)).where(WebhookLog.match_status == "UNMATCHED")),
        "open_reports": await session.scalar(select(func.count(ClientErrorReport.id)).where(ClientErrorReport.status == "open"))}


@router.post("/licenses/manual", status_code=201)
async def create_manual_license(body: ManualLicense, session: AsyncSession = Depends(get_session), user: User = Depends(admin_user)):
    owner = await session.scalar(select(User).where(User.email == body.user_email.lower(), User.is_active.is_(True)))
    plan = await session.get(ProductPlan, body.plan_id)
    if not owner or not plan or not plan.is_active:
        raise HTTPException(404, "Tài khoản hoặc gói dịch vụ không tồn tại/không hoạt động.")
    record = License(user_id=owner.id, product_id=plan.product_id, plan_id=plan.id,
        license_key=generate_license_key(), status="active", max_devices=plan.max_devices,
        expires_at=datetime.now(timezone.utc) + timedelta(days=plan.duration_days) if plan.duration_days else None,
        performed_by=user.id, admin_note=body.admin_note)
    session.add(record)
    await session.flush()
    audit(session, user, "license.manual", record.id, body.admin_note)
    await session.commit()
    return await license_view(session, record)


@router.post("/licenses/{license_id}/extend")
async def extend_license(license_id: UUID, body: ExtendLicense, session: AsyncSession = Depends(get_session), user: User = Depends(admin_user)):
    record = await locked_license(session, license_id)
    if record.status == "revoked" or record.expires_at is None:
        raise HTTPException(400, "Không thể gia hạn bản quyền đã thu hồi hoặc vĩnh viễn.")
    record.expires_at = max(datetime.now(timezone.utc), utc(record.expires_at)) + timedelta(days=body.days)
    record.status, record.performed_by, record.admin_note = "active", user.id, body.admin_note
    audit(session, user, "license.extend", record.id, f"+{body.days} ngày: {body.admin_note}")
    await session.commit()
    return await license_view(session, record)


@router.post("/licenses/{license_id}/revoke")
async def revoke_license(license_id: UUID, body: Note, session: AsyncSession = Depends(get_session), user: User = Depends(admin_user)):
    record = await locked_license(session, license_id)
    record.status, record.performed_by, record.admin_note = "revoked", user.id, body.admin_note
    devices = await session.scalars(select(LicenseActivation).where(LicenseActivation.license_id == record.id, LicenseActivation.revoked_at.is_(None)))
    for device in devices:
        device.revoked_at = datetime.now(timezone.utc)
    audit(session, user, "license.revoke", record.id, body.admin_note)
    await session.commit()
    return await license_view(session, record)


@router.get("/licenses/{license_id}/activations")
async def license_activations(license_id: UUID, session: AsyncSession = Depends(get_session)):
    await locked_license(session, license_id)
    devices = await session.scalars(select(LicenseActivation).where(LicenseActivation.license_id == license_id).order_by(LicenseActivation.activated_at.desc()))
    return [{**fields(d, "id", "device_name", "app_version", "activated_at", "last_seen_at", "revoked_at"), "hwid_masked": "***" + d.hwid[-4:]} for d in devices]


@router.post("/licenses/{license_id}/activations/{activation_id}/revoke")
async def revoke_activation(license_id: UUID, activation_id: UUID, body: Note, session: AsyncSession = Depends(get_session), user: User = Depends(admin_user)):
    await locked_license(session, license_id)
    record = await session.scalar(select(LicenseActivation).where(LicenseActivation.id == activation_id, LicenseActivation.license_id == license_id).with_for_update())
    if not record:
        raise HTTPException(404, "Không tìm thấy thiết bị của bản quyền này.")
    if record.revoked_at is None:
        record.revoked_at = datetime.now(timezone.utc)
    audit(session, user, "activation.revoke", record.id, body.admin_note)
    await session.commit()
    return {"ok": True}


@router.get("/deposits")
async def deposits(session: AsyncSession = Depends(get_session), status: str | None = None,
        from_date: datetime | None = None, to_date: datetime | None = None,
        limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    stmt = date_filter(select(DepositOrder), DepositOrder.created_at, from_date, to_date)
    if status:
        stmt = stmt.where(DepositOrder.status == status)
    return (await session.scalars(stmt.order_by(DepositOrder.created_at.desc(), DepositOrder.id).limit(limit).offset(offset))).all()


@router.get("/wallet-transactions")
async def wallet_transactions(session: AsyncSession = Depends(get_session), user_email: str | None = None,
        from_date: datetime | None = None, to_date: datetime | None = None,
        limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    stmt = date_filter(select(WalletTransaction).join(User, User.id == WalletTransaction.user_id), WalletTransaction.created_at, from_date, to_date)
    if user_email:
        stmt = stmt.where(User.email == user_email.lower())
    return (await session.scalars(stmt.order_by(WalletTransaction.created_at.desc(), WalletTransaction.id).limit(limit).offset(offset))).all()


async def financial_csv(session, model, columns, filename, from_date, to_date):
    from .csv_export import csv_response
    stmt = date_filter(select(model), model.created_at, from_date, to_date).order_by(model.created_at, model.id)
    return csv_response(stmt, columns, lambda row: [getattr(row[0], name) for name in columns], filename)


@router.get("/reports/deposits/export-csv")
async def deposits_csv(session: AsyncSession = Depends(get_session), from_date: datetime | None = None, to_date: datetime | None = None):
    return await financial_csv(session, DepositOrder,
        ["deposit_code", "user_id", "expected_amount_vnd", "actual_amount_vnd", "bonus_amount_vnd", "status", "paid_at", "created_at"], "deposits.csv", from_date, to_date)


@router.get("/reports/wallet-transactions/export-csv")
async def ledger_csv(session: AsyncSession = Depends(get_session), from_date: datetime | None = None, to_date: datetime | None = None):
    return await financial_csv(session, WalletTransaction,
        ["id", "user_id", "tx_type", "amount_vnd", "balance_before_vnd", "balance_after_vnd", "reference_id", "external_tx_ref", "tag", "performed_by", "admin_note", "created_at"], "wallet-transactions.csv", from_date, to_date)


@router.get("/support/search")
async def support_search(q: str = Query(min_length=3, max_length=254), limit: int = Query(50, ge=1, le=100), session: AsyncSession = Depends(get_session)):
    q = q.strip()
    if len(q) < 3:
        raise HTTPException(422, "Từ khóa cần ít nhất 3 ký tự.")
    pattern = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    def matches(column):
        return column.ilike(pattern, escape="\\")
    direct_users = (await session.scalars(select(User).where(or_(matches(User.email), matches(User.full_name))).limit(limit))).all()
    direct_licenses = (await session.scalars(select(License).where(matches(License.license_key)).limit(limit))).all()
    direct_reports = (await session.scalars(select(ClientErrorReport).where(matches(ClientErrorReport.trace_id)).limit(limit))).all()
    direct_deposits = (await session.scalars(select(DepositOrder).where(matches(DepositOrder.deposit_code)).limit(limit))).all()
    user_ids = {u.id for u in direct_users} | {l.user_id for l in direct_licenses} | {d.user_id for d in direct_deposits} | {r.user_id for r in direct_reports if r.user_id}
    users = (await session.scalars(select(User).where(User.id.in_(user_ids)).limit(limit))).all()
    licenses = (await session.scalars(select(License).where(or_(matches(License.license_key), License.user_id.in_(user_ids))).limit(limit))).all()
    reports = (await session.scalars(select(ClientErrorReport).where(or_(matches(ClientErrorReport.trace_id), ClientErrorReport.user_id.in_(user_ids), matches(ClientErrorReport.license_key))).limit(limit))).all()
    deposits = (await session.scalars(select(DepositOrder).where(or_(matches(DepositOrder.deposit_code), DepositOrder.user_id.in_(user_ids))).limit(limit))).all()
    orders = (await session.scalars(select(Order).where(or_(matches(Order.order_code), Order.user_id.in_(user_ids), Order.target_license_id.in_([l.id for l in licenses]))).limit(limit))).all()
    from sqlalchemy import String, cast
    codes = [d.deposit_code for d in deposits]
    webhook_matches = [matches(WebhookLog.external_tx_ref), matches(cast(WebhookLog.raw_payload, String))]
    webhook_matches.extend(cast(WebhookLog.raw_payload, String).contains(code, autoescape=True) for code in codes)
    webhooks = (await session.scalars(select(WebhookLog).where(or_(*webhook_matches)).limit(limit))).all()
    return {
        "users": [fields(u, "id", "email", "full_name", "role", "is_active") for u in users],
        "licenses": [await license_view(session, l) for l in licenses],
        "deposits": [fields(d, "id", "user_id", "deposit_code", "status", "actual_amount_vnd", "created_at") for d in deposits],
        "orders": [fields(o, "id", "order_code", "user_id", "target_license_id", "status", "amount_vnd", "created_at") for o in orders],
        "reports": [fields(r, "id", "trace_id", "source", "user_id", "error_summary", "status", "created_at") for r in reports],
        "webhooks": [fields(w, "id", "provider", "external_tx_ref", "match_status", "processed_at") for w in webhooks],
    }
