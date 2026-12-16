"""Official payOS SDK boundary. No credential, checkout URL or payload logging."""
import base64
from functools import lru_cache
from io import BytesIO
from urllib.parse import urlsplit

from fastapi import HTTPException
from payos import AsyncPayOS
from payos.types import CreatePaymentLinkRequest
import qrcode

from .config import get_settings


def client():
    settings = get_settings()
    if not all((settings.payos_client_id, settings.payos_api_key, settings.payos_checksum_key)):
        raise HTTPException(503, 'Chưa cấu hình đầy đủ thanh toán payOS.')
    return AsyncPayOS(client_id=settings.payos_client_id, api_key=settings.payos_api_key,
                      checksum_key=settings.payos_checksum_key, timeout=12, max_retries=0)


async def create_link(order, payment, purchase_id=None):
    base = str(get_settings().frontend_url).rstrip('/')
    return_url = (f'{base}/tai-khoan?tab=licenses&purchase={purchase_id}' if purchase_id
                  else f'{base}/tai-khoan?payment_deposit={order.id}')
    try:
        async with client() as gateway:
            result = await gateway.payment_requests.create(CreatePaymentLinkRequest(
                order_code=payment.order_code, amount=order.expected_amount_vnd,
                description=order.deposit_code, return_url=return_url,
                cancel_url=return_url + '&payment_cancelled=1',
                expired_at=int(order.expires_at.timestamp()),
            ))
        parsed = urlsplit(result.checkout_url)
        if (result.order_code != payment.order_code or result.amount != order.expected_amount_vnd
                or result.currency != 'VND' or parsed.scheme != 'https'
                or parsed.hostname not in ('pay.payos.vn', 'payos.vn')
                or not all((result.payment_link_id, result.qr_code, result.account_number))):
            raise ValueError('Unexpected gateway response')
        return result
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(502, 'Chưa tạo được mã payOS. Vui lòng thử lại sau.') from None


async def retrieve_link(identifier):
    try:
        async with client() as gateway:
            return await gateway.payment_requests.get(identifier)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, 'Chưa thể đối soát với payOS. Vui lòng thử lại.') from None


async def verify_webhook(raw):
    try:
        async with client() as gateway:
            return await gateway.webhooks.verify(raw)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, 'Chữ ký hoặc dữ liệu webhook payOS không hợp lệ.') from None


@lru_cache(maxsize=64)
def qr_image(raw):
    image = qrcode.make(raw)
    buffer = BytesIO()
    image.save(buffer, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buffer.getvalue()).decode('ascii')


def display(payment):
    return {
        'payment_provider': 'payos',
        'payment_url': payment.checkout_url,
        'payment_description': payment.description,
        'qr_url': qr_image(payment.qr_code) if payment.qr_code else '',
        'bank_info': {'bank_id': payment.bank_bin or '', 'account_no': payment.account_number or '',
                      'account_name': payment.account_name or ''},
    }
