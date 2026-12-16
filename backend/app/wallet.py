import asyncio
import re
import secrets
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from .auth import current_user
from .config import get_settings
from .db import get_session
from .email_service import email_service
from .enums import DepositStatus, MatchStatus, TransactionType
from .models import DepositOrder, PayOSPayment, Purchase, User, Wallet, WalletTransaction, WebhookLog
from .payment_lock import lock_bank_reference
from .settings_service import settings_service
from .telegram_service import telegram_service

wallet_router = APIRouter(prefix="/api/v1/wallet", tags=["wallet"])
webhook_router = APIRouter(prefix="/api/v1/webhooks", tags=["webhooks"])
DbSession = Annotated[AsyncSession, Depends(get_session)]

CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


class DepositRequest(BaseModel):
    amount_vnd: int = Field(gt=0, le=10**9)


class DepositOrderView(BaseModel):
    id: UUID
    deposit_code: str
    expected_amount_vnd: int
    actual_amount_vnd: int | None
    bonus_amount_vnd: int = 0
    status: str
    expires_at: datetime
    paid_at: datetime | None
    qr_url: str
    bank_info: dict[str, str]
    payment_provider: str = 'bank'
    payment_url: str | None = None
    payment_description: str | None = None


class WalletTransactionView(BaseModel):
    id: UUID
    tx_type: str
    amount_vnd: int
    balance_before_vnd: int
    balance_after_vnd: int
    tag: str | None
    created_at: datetime


class WalletView(BaseModel):
    balance_vnd: int
    transactions: list[WalletTransactionView]


def build_vietqr_url(bank_id: str, account_no: str, account_name: str, amount_vnd: int, code: str) -> str:
    if not (bank_id and account_no):
        return ""
    safe_name = urllib.parse.quote(account_name)
    return (
        f"https://img.vietqr.io/image/{bank_id}-{account_no}-compact2.png"
        f"?amount={amount_vnd}&addInfo={code}&accountName={safe_name}"
    )


async def generate_deposit_code(session: AsyncSession, prefix: str = "NAP") -> str:
    for _ in range(10):
        random_suffix = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        code = f"{prefix}{random_suffix}"
        exists = await session.scalar(select(DepositOrder.id).where(DepositOrder.deposit_code == code))
        if not exists:
            return code
    raise HTTPException(500, "Không thể sinh mã nạp tiền độc nhất. Vui lòng thử lại.")


@wallet_router.get("", response_model=WalletView)
async def get_wallet(user: Annotated[User, Depends(current_user)], session: DbSession):
    wallet = await session.scalar(select(Wallet).where(Wallet.user_id == user.id))
    if wallet is None:
        wallet = Wallet(user_id=user.id, balance_vnd=0)
        session.add(wallet)
        await session.commit()
    transactions = await session.scalars(
        select(WalletTransaction)
        .where(WalletTransaction.user_id == user.id)
        .order_by(WalletTransaction.created_at.desc(), WalletTransaction.id)
        .limit(50)
    )
    return WalletView(
        balance_vnd=wallet.balance_vnd,
        transactions=[
            WalletTransactionView(
                id=tx.id,
                tx_type=tx.tx_type,
                amount_vnd=tx.amount_vnd,
                balance_before_vnd=tx.balance_before_vnd,
                balance_after_vnd=tx.balance_after_vnd,
                tag=tx.tag,
                created_at=tx.created_at,
            )
            for tx in transactions
        ],
    )


@wallet_router.post("/deposits", response_model=DepositOrderView, status_code=201)
async def create_deposit(
    body: DepositRequest,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    return await prepare_deposit(body, user, session)


async def prepare_deposit(body, user, session, purchase=None):
    settings = await settings_service.read(session)
    min_amount = settings.get("min_deposit_vnd", 10000)
    if not purchase and body.amount_vnd < min_amount:
        raise HTTPException(400, f"Số tiền nạp tối thiểu là {min_amount:,} đ.")

    prefix = settings.get("deposit_code_prefix") or "NAP"
    deposit_code = await generate_deposit_code(session, prefix)
    expire_minutes = settings.get("qr_expire_minutes", 15)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=expire_minutes)

    order = DepositOrder(
        user_id=user.id,
        deposit_code=deposit_code,
        expected_amount_vnd=body.amount_vnd,
        status=DepositStatus.PENDING.value,
        expires_at=expires_at,
    )
    session.add(order)
    payment_display = {}
    if get_settings().payment_provider == 'payos':
        from . import payos_gateway
        await session.flush()
        payment = PayOSPayment(deposit_id=order.id, order_code=secrets.randbelow(2**53 - 1) + 1)
        session.add(payment)
        if purchase:
            purchase.deposit_id = order.id
            session.add(purchase)
        # Persist identity before contacting payOS. A timeout cannot lose the mapping.
        await session.commit()
        link = (await payos_gateway.create_link(order, payment, purchase.id) if purchase
                else await payos_gateway.create_link(order, payment))
        payment.payment_link_id = link.payment_link_id
        payment.checkout_url = link.checkout_url
        payment.qr_code = link.qr_code
        payment.bank_bin = link.bin
        payment.account_number = link.account_number
        payment.account_name = link.account_name
        payment.description = link.description
        await session.commit()
        payment_display = payos_gateway.display(payment)
    else:
        await session.commit()

    bank_id = settings.get("vietqr_bank_id") or ""
    account_no = settings.get("vietqr_account_no") or ""
    account_name = settings.get("vietqr_account_name") or ""
    qr_url = build_vietqr_url(bank_id, account_no, account_name, body.amount_vnd, deposit_code)

    return DepositOrderView(
        id=order.id,
        deposit_code=order.deposit_code,
        expected_amount_vnd=order.expected_amount_vnd,
        actual_amount_vnd=order.actual_amount_vnd,
        bonus_amount_vnd=order.bonus_amount_vnd or 0,
        status=order.status,
        expires_at=order.expires_at,
        paid_at=order.paid_at,
        **({'qr_url': qr_url, 'bank_info': {
            "bank_id": bank_id,
            "account_no": account_no,
            "account_name": account_name,
        }} | payment_display),
    )


@wallet_router.get("/deposits/{deposit_id}", response_model=DepositOrderView)
async def get_deposit(
    deposit_id: UUID,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    order = await session.scalar(
        select(DepositOrder).where(DepositOrder.id == deposit_id, DepositOrder.user_id == user.id)
    )
    if order is None:
        raise HTTPException(404, "Không tìm thấy lệnh nạp tiền.")

    settings = await settings_service.read(session)
    bank_id = settings.get("vietqr_bank_id") or ""
    account_no = settings.get("vietqr_account_no") or ""
    account_name = settings.get("vietqr_account_name") or ""
    qr_url = build_vietqr_url(bank_id, account_no, account_name, order.expected_amount_vnd, order.deposit_code)
    payment = await session.get(PayOSPayment, order.id)
    payment_display = {}
    if payment:
        from .payos_gateway import display
        payment_display = display(payment)

    return DepositOrderView(
        id=order.id,
        deposit_code=order.deposit_code,
        expected_amount_vnd=order.expected_amount_vnd,
        actual_amount_vnd=order.actual_amount_vnd,
        bonus_amount_vnd=order.bonus_amount_vnd or 0,
        status=order.status,
        expires_at=order.expires_at,
        paid_at=order.paid_at,
        **({'qr_url': qr_url, 'bank_info': {
            "bank_id": bank_id,
            "account_no": account_no,
            "account_name": account_name,
        }} | payment_display),
    )


def verify_webhook_token(
    authorization: Annotated[str | None, Header()] = None,
    x_webhook_secret: Annotated[str | None, Header()] = None,
):
    expected_secret = get_settings().bank_webhook_secret
    if not expected_secret:
        if get_settings().app_env not in ("development", "test"):
            raise HTTPException(503, "Chưa cấu hình xác thực webhook ngân hàng.")
        return
    token = ""
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
    elif x_webhook_secret:
        token = x_webhook_secret.strip()
    if token != expected_secret:
        raise HTTPException(401, "Mã bí mật xác thực webhook không hợp lệ.")


@webhook_router.post("/bank")
async def receive_bank_webhook(
    request: Request,
    session: DbSession,
    _: Annotated[None, Depends(verify_webhook_token)] = None,
):
    if get_settings().payment_provider == 'payos':
        raise HTTPException(503, 'Kênh thanh toán hiện tại dùng webhook payOS riêng.')
    try:
        data: dict[str, Any] = await request.json()
    except Exception:
        raise HTTPException(400, "Dữ liệu webhook không phải JSON hợp lệ.")

    if not isinstance(data, dict):
        raise HTTPException(422, "Webhook phải là một đối tượng JSON.")
    transactions = data.get("transactions")
    if transactions is not None and (
        not isinstance(transactions, list) or not transactions
        or not all(isinstance(item, dict) for item in transactions)
    ):
        raise HTTPException(422, "Danh sách giao dịch không hợp lệ.")
    # Giao dịch chi không được cộng vào ví dù có cùng nội dung mã nạp.
    if str(data.get("transferType", "in")).lower() != "in":
        return {"status": "ignored", "message": "Bỏ qua giao dịch không phải tiền vào."}

    # Trích xuất mã giao dịch ngân hàng
    tx_id_raw = (
        data.get("id")
        or data.get("transaction_id")
        or data.get("ref")
        or data.get("reference")
        or data.get("referenceCode")
    )
    if not tx_id_raw:
        # Nếu payload của SePay dạng lồng nhau hoặc list
        transactions = data.get("transactions")
        if isinstance(transactions, list) and len(transactions) > 0:
            tx_id_raw = transactions[0].get("id") or transactions[0].get("reference")
    external_tx_ref = str(tx_id_raw or "")

    if not external_tx_ref:
        raise HTTPException(422, "Thiếu mã định danh giao dịch ngân hàng (id/ref).")

    if len(external_tx_ref) > 150:
        raise HTTPException(422, "Mã giao dịch ngân hàng quá dài.")
    return await apply_bank_transfer(session, data, external_tx_ref)


async def apply_bank_transfer(session, data, external_tx_ref, background_tasks=None):
    await lock_bank_reference(session, external_tx_ref)
    try:
        return await process_bank_transfer(session, data, external_tx_ref, background_tasks)
    except IntegrityError:
        # A manual assignment or another writer may win the UNIQUE race.
        # Roll back the complete losing credit, including wallet/bonus/deposit mutations.
        await session.rollback()
        credited = await session.scalar(select(WalletTransaction.id).where(
            WalletTransaction.external_tx_ref == external_tx_ref))
        if not credited:
            raise
        return await record_duplicate(session, data, external_tx_ref)


@webhook_router.post('/payos')
async def receive_payos_webhook(request: Request, session: DbSession, background_tasks: BackgroundTasks):
    from . import payos_gateway
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 65536:
            raise HTTPException(413, 'Webhook quá lớn.')
    event = await payos_gateway.verify_webhook(bytes(raw))
    if event.code != '00':
        return {'success': True, 'status': 'ignored'}
    payment = await session.scalar(select(PayOSPayment).where(PayOSPayment.order_code == event.order_code))
    if payment is None:
        # payOS sends a signed demonstration event when confirming this endpoint.
        # Unknown identifiers are acknowledged but can never create a wallet credit.
        return {'success': True, 'status': 'unknown_order'}
    order = await session.get(DepositOrder, payment.deposit_id)
    if (event.currency != 'VND' or event.amount <= 0 or not event.reference
            or len(event.reference) > 140
            or event.payment_link_id != payment.payment_link_id
            or payment.account_number not in {event.account_number, event.virtual_account_number}):
        raise HTTPException(400, 'Giao dịch payOS không khớp lệnh nạp.')
    confirmed = await payos_gateway.retrieve_link(payment.order_code)
    if (confirmed.id != payment.payment_link_id or confirmed.order_code != payment.order_code
            or confirmed.amount != order.expected_amount_vnd):
        raise HTTPException(400, 'Thông tin đối soát payOS không khớp.')
    transactions = [item for item in confirmed.transactions if item.reference == event.reference]
    if (len(transactions) != 1 or transactions[0].amount != event.amount
            or payment.account_number not in {transactions[0].account_number, transactions[0].virtual_account_number}):
        raise HTTPException(503, 'Chưa xác minh được giao dịch thực nhận tại payOS.')
    direct = await session.scalar(select(Purchase.id).where(Purchase.deposit_id == order.id))
    if direct and (confirmed.status != "PAID" or confirmed.amount_paid != event.amount
                   or confirmed.amount_remaining != 0 or len(confirmed.transactions) != 1):
        raise HTTPException(503, "Đang chờ payOS xác nhận thanh toán đầy đủ.")
    result = await apply_bank_transfer(session, {
        'amount': event.amount, 'description': order.deposit_code, 'transferType': 'in',
        'payos': event.model_dump(mode='json'),
    }, 'payos:' + event.reference, background_tasks)
    return {'success': True, **result}


async def record_duplicate(session, data, external_tx_ref):
    session.add(WebhookLog(provider="bank", external_tx_ref=external_tx_ref,
        raw_payload=data, match_status=MatchStatus.DUPLICATE.value,
        error_message="Giao dịch ngân hàng trùng lặp."))
    await session.commit()
    return {"status": "duplicate", "message": "Giao dịch đã được ghi nhận trước đó."}


async def process_bank_transfer(session, data, external_tx_ref, background_tasks=None):
    # Kiểm tra Idempotency (Trùng lặp giao dịch)
    duplicate_tx = await session.scalar(
        select(WalletTransaction.id).where(WalletTransaction.external_tx_ref == external_tx_ref)
    )
    unmatched = await session.scalar(select(WebhookLog.id).where(
        WebhookLog.external_tx_ref == external_tx_ref,
        WebhookLog.match_status == MatchStatus.UNMATCHED.value,
    ).limit(1))
    if duplicate_tx or unmatched:
        return await record_duplicate(session, data, external_tx_ref)

    # Trích xuất số tiền thực nhận
    amount_raw = (
        data.get("amount")
        or data.get("transferAmount")
        or data.get("amount_in")
        or (data.get("transactions") and data["transactions"][0].get("amount"))
        or 0
    )
    from .bank_payload import received_amount
    actual_amount = received_amount(data) or 0

    if actual_amount <= 0:
        log = WebhookLog(
            provider="bank",
            external_tx_ref=external_tx_ref,
            raw_payload=data,
            match_status=MatchStatus.UNMATCHED.value,
            error_message=f"Số tiền không hợp lệ: {amount_raw}",
        )
        session.add(log)
        await session.commit()
        return {"status": "unmatched", "message": "Số tiền giao dịch không hợp lệ."}

    # Trích xuất nội dung chuyển khoản
    description = (
        data.get("content")
        or data.get("description")
        or data.get("orderCode")
        or data.get("text")
        or (data.get("transactions") and data["transactions"][0].get("description"))
        or ""
    )
    settings = await settings_service.read(session)
    prefix = settings.get("deposit_code_prefix") or "NAP"
    # Giữ nhận diện NAP cũ khi quản trị viên thay đổi tiền tố.
    match = re.search(r"\b(?:" + re.escape(prefix) + r"|NAP)[2-9A-HJ-NP-Z]{4,10}\b", str(description), re.IGNORECASE)
    if not match:
        log = WebhookLog(
            provider="bank",
            external_tx_ref=external_tx_ref,
            raw_payload=data,
            match_status=MatchStatus.UNMATCHED.value,
            error_message="Không tìm thấy mã nạp tiền NAPxxxxxx trong nội dung chuyển khoản.",
        )
        session.add(log)
        await session.commit()
        asyncio.create_task(
            telegram_service.alert_webhook_unmatched(
                provider="bank",
                external_tx_ref=external_tx_ref,
                amount=actual_amount,
                raw_content=str(description)[:150],
            )
        )
        return {"status": "unmatched", "message": "Không tìm thấy mã nạp tiền trong nội dung."}

    deposit_code = match.group(0).upper()
    order = await session.scalar(select(DepositOrder).where(DepositOrder.deposit_code == deposit_code).with_for_update())
    if not order:
        log = WebhookLog(
            provider="bank",
            external_tx_ref=external_tx_ref,
            raw_payload=data,
            match_status=MatchStatus.UNMATCHED.value,
            error_message=f"Mã nạp {deposit_code} không tồn tại trên hệ thống.",
        )
        session.add(log)
        await session.commit()
        asyncio.create_task(
            telegram_service.alert_webhook_unmatched(
                provider="bank",
                external_tx_ref=external_tx_ref,
                amount=actual_amount,
                raw_content=str(description)[:150],
            )
        )
        return {"status": "unmatched", "message": "Mã nạp tiền không tồn tại."}

    # Khóa dòng ví (FOR UPDATE) để đảm bảo tính nguyên tử
    wallet = await session.scalar(
        select(Wallet).where(Wallet.user_id == order.user_id).with_for_update()
    )
    if wallet is None:
        wallet = Wallet(user_id=order.user_id, balance_vnd=0)
        session.add(wallet)
        await session.flush()

    balance_before = wallet.balance_vnd
    balance_after = balance_before + actual_amount
    wallet.balance_vnd = balance_after

    now = datetime.now(timezone.utc)

    # Kịch bản 5: Quét lại mã QR cũ (REUSED_QR)
    if order.status in {DepositStatus.PAID.value, DepositStatus.PAID_MISMATCH.value}:
        tx = WalletTransaction(
            user_id=order.user_id,
            tx_type=TransactionType.DEPOSIT.value,
            amount_vnd=actual_amount,
            balance_before_vnd=balance_before,
            balance_after_vnd=balance_after,
            reference_id=order.id,
            external_tx_ref=external_tx_ref,
            tag=MatchStatus.REUSED_QR.value,
            admin_note="Khách quét lại mã QR cũ, hệ thống tự động cộng dồn ví.",
        )
        session.add(tx)
        log = WebhookLog(
            provider="bank",
            external_tx_ref=external_tx_ref,
            raw_payload=data,
            match_status=MatchStatus.REUSED_QR.value,
            error_message=None,
        )
        session.add(log)
        await session.commit()
        return {
            "status": "reused_qr",
            "message": "Quét lại mã QR cũ, đã cộng đúng số tiền thực nhận vào ví.",
            "credited_amount": actual_amount,
        }

    # Kịch bản 1: Khách sửa số tiền khi quét QR (PAID_MISMATCH vs PAID)
    order.paid_at = now
    order.actual_amount_vnd = actual_amount
    if actual_amount != order.expected_amount_vnd:
        order.status = DepositStatus.PAID_MISMATCH.value
        match_status = MatchStatus.MISMATCH_AMOUNT.value
    else:
        order.status = DepositStatus.PAID.value
        match_status = MatchStatus.MATCHED.value

    tx = WalletTransaction(
        user_id=order.user_id,
        tx_type=TransactionType.DEPOSIT.value,
        amount_vnd=actual_amount,
        balance_before_vnd=balance_before,
        balance_after_vnd=balance_after,
        reference_id=order.id,
        external_tx_ref=external_tx_ref,
        tag=match_status,
        admin_note=None if match_status == MatchStatus.MATCHED.value else f"Lệch số tiền: dự kiến {order.expected_amount_vnd:,} đ, thực nhận {actual_amount:,} đ",
    )
    session.add(tx)

    # Tính thưởng khuyến mãi nạp ví (xét trên actual_amount thực nhận)
    bonus_amount = 0
    settings = await settings_service.read(session)
    purchase = await session.scalar(select(Purchase).where(Purchase.deposit_id == order.id).with_for_update())
    if not purchase and settings.get("deposit_promo_enabled"):
        promo_percent = int(settings.get("deposit_promo_percent") or 0)
        promo_min_vnd = int(settings.get("deposit_promo_min_vnd") or 0)
        if promo_percent > 0 and actual_amount >= promo_min_vnd:
            bonus_amount = int(actual_amount * promo_percent / 100)
            if bonus_amount > 0:
                order.bonus_amount_vnd = bonus_amount
                bonus_before = balance_after
                bonus_after = bonus_before + bonus_amount
                wallet.balance_vnd = bonus_after
                balance_after = bonus_after

                bonus_tx = WalletTransaction(
                    user_id=order.user_id,
                    tx_type=TransactionType.BONUS.value,
                    amount_vnd=bonus_amount,
                    balance_before_vnd=bonus_before,
                    balance_after_vnd=bonus_after,
                    reference_id=order.id,
                    external_tx_ref=f"BONUS_{external_tx_ref}",
                    tag="DEPOSIT_PROMO",
                    admin_note=f"Thưởng khuyến mãi nạp ví {promo_percent}% cho số tiền {actual_amount:,} đ",
                )
                session.add(bonus_tx)

    log = WebhookLog(
        provider="bank",
        external_tx_ref=external_tx_ref,
        raw_payload=data,
        match_status=match_status,
        error_message=None,
    )
    session.add(log)
    from .notifications import notify
    if purchase:
        from .shopping import settle
        from .orders import deliver
        mails = await settle(session, purchase, order, external_tx_ref)
        await session.commit()
        for mail in mails:
            if background_tasks is not None:
                background_tasks.add_task(deliver, mail)
            else:
                await deliver(mail)
        return {"status": "success", "match_status": match_status,
                "credited_amount": actual_amount, "bonus_amount": 0}
    await notify(session,order.user_id,f'deposit:{order.id}','Nạp tiền thành công',
        f'Lệnh {order.deposit_code} đã nhận {actual_amount:,} đ. Số dư ví đã được cập nhật.')
    await session.commit()

    # Gửi email biên nhận nạp tiền tự động
    try:
        target_user = await session.get(User, order.user_id)
        if target_user:
            receipt = dict(to_email=target_user.email, amount_vnd=actual_amount,
                           balance_after_vnd=balance_after, code=order.deposit_code)
            if background_tasks is not None:
                background_tasks.add_task(email_service.send_deposit_receipt, **receipt)
            else:
                await email_service.send_deposit_receipt(**receipt)
    except Exception:
        pass

    return {
        "status": "success",
        "match_status": match_status,
        "credited_amount": actual_amount,
        "bonus_amount": bonus_amount,
    }
