import logging
import json
import os
import tempfile
import base64
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr
from html import escape
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi.concurrency import run_in_threadpool
from .config import get_settings
from .email_templates import email_layout, plain_text, LOGO_NAME, LOGO_PATH

logger = logging.getLogger("email_service")


class EmailService:
    """Service gửi email giao dịch, hỗ trợ mock/logger và HTTP API (Resend/Brevo)."""

    def __init__(self):
        self.sent_emails: list[dict[str, Any]] = []

    def is_configured(self) -> bool:
        settings = get_settings()
        if settings.email_provider == 'memory':
            return settings.app_env in ('development', 'test')
        if not settings.email_from:
            return False
        if settings.email_provider == 'brevo':
            return bool(settings.brevo_api_key)
        if settings.email_provider == 'resend':
            return bool(settings.resend_api_key)
        if settings.email_provider == 'smtp':
            return bool(settings.smtp_host)
        return False

    async def send_email(self, to_email: str, subject: str, body_html: str, body_text: str | None = None, *, idempotency_key: str | None = None) -> bool:
        accepted = False
        try:
            accepted = await self._deliver(to_email, subject, body_html, body_text, idempotency_key=idempotency_key)
            return accepted
        finally:
            settings = get_settings()
            try:
                with tempfile.NamedTemporaryFile(mode="w", dir=settings.log_dir, delete=False) as tmp:
                    json.dump(dict(accepted=bool(accepted), provider=settings.email_provider,
                                   at=datetime.now(timezone.utc).isoformat()), tmp)
                os.replace(tmp.name, settings.log_dir / "mail-status.json")
            except OSError:
                logger.warning("Unable to record mail service status")

    async def _deliver(self, to_email, subject, body_html, body_text, *, idempotency_key):
        settings = get_settings()
        provider = settings.email_provider
        if provider == "disabled":
            return False
        body_text = body_text or plain_text(body_html)
        logo_url = settings.email_logo_url
        if not logo_url or not logo_url.startswith('https://'):
            logo_url = None
        # Brevo does not officially support inline CID images. Use a public HTTPS asset.
        if provider != 'brevo':
            logo_url = logo_url or f'cid:{LOGO_NAME}'
        body_html = email_layout(subject, body_html, logo_url)
        if provider == "memory":
            if settings.app_env not in ("development", "test"):
                return False
            self.sent_emails.append({"to": to_email, "subject": subject, "body_html": body_html, "body_text": body_text, "sent_at": datetime.now()})
            return True
        if not settings.email_from:
            return False
        try:
            if provider == "smtp":
                if not settings.smtp_host:
                    return False
                message = EmailMessage()
                message["From"] = formataddr((settings.email_from_name, settings.email_from))
                message["To"] = to_email
                message["Subject"] = subject
                if idempotency_key:
                    message["Message-ID"] = f"<{idempotency_key}@{settings.email_from.split('@')[-1]}>"
                message.set_content(body_text or "Vui lòng xem phiên bản HTML của email.")
                message.add_alternative(body_html, subtype="html")
                message.get_payload()[-1].add_related(LOGO_PATH.read_bytes(), maintype='image', subtype='png', cid=f'<{LOGO_NAME}>', filename=LOGO_NAME, disposition='inline')
                def smtp_send():
                    factory = smtplib.SMTP_SSL if settings.smtp_security == "ssl" else smtplib.SMTP
                    options = {"timeout": 15}
                    if settings.smtp_security == "ssl":
                        options["context"] = ssl.create_default_context()
                    with factory(settings.smtp_host, settings.smtp_port, **options) as smtp:
                        if settings.smtp_security == "starttls":
                            smtp.starttls(context=ssl.create_default_context())
                        if settings.smtp_username:
                            smtp.login(settings.smtp_username, settings.smtp_password or "")
                        return not smtp.send_message(message)
                return await run_in_threadpool(smtp_send)
            if provider == "resend":
                if not settings.resend_api_key:
                    return False
                url = "https://api.resend.com/emails"
                headers = {"Authorization": f"Bearer {settings.resend_api_key}"}
                if idempotency_key:
                    headers["Idempotency-Key"] = idempotency_key
                payload = {"from": formataddr((settings.email_from_name, settings.email_from)), "to": [to_email], "subject": subject, "html": body_html}
                payload['attachments'] = [{'filename': LOGO_NAME, 'content': base64.b64encode(LOGO_PATH.read_bytes()).decode('ascii'), 'content_id': LOGO_NAME}]
                if body_text:
                    payload["text"] = body_text
                identifier = "id"
            else:
                if not settings.brevo_api_key:
                    return False
                url = "https://api.brevo.com/v3/smtp/email"
                headers = {"api-key": settings.brevo_api_key}
                payload = {"sender": {"email": settings.email_from, "name": settings.email_from_name}, "to": [{"email": to_email}], "subject": subject, "htmlContent": body_html}
                if body_text:
                    payload["textContent"] = body_text
                if idempotency_key:
                    payload['headers'] = {'IdempotencyKey': idempotency_key}
                identifier = "messageId"
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.post(url, headers=headers, json=payload)
                response.raise_for_status()
                confirmation = response.json()
                return isinstance(confirmation, dict) and bool(confirmation.get(identifier))
        except (httpx.HTTPError, smtplib.SMTPException, OSError, ValueError):
            # Không ghi exception: lỗi HTTP/SMTP có thể chứa credential hoặc nội dung thư.
            logger.warning("email_delivery_failed provider=%s", provider)
            return False
        return False

    async def send_deposit_receipt(self, to_email: str, amount_vnd: int, balance_after_vnd: int, code: str):
        code = escape(code)
        subject = f"Biên nhận nạp tiền thành công: {code}"
        html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e5e5e5; border-radius: 8px;">
            <h2 style="color: #16a34a;">Nạp tiền vào ví thành công!</h2>
            <p>Hệ thống đã khớp lệnh nạp tiền tự động qua VietQR cho tài khoản <strong>{escape(to_email)}</strong>.</p>
            <ul>
                <li>Số tiền nạp: <strong>{amount_vnd:,} VNĐ</strong></li>
                <li>Số dư ví hiện tại: <strong>{balance_after_vnd:,} VNĐ</strong></li>
                <li>Mã giao dịch: <strong>{code}</strong></li>
            </ul>
            <p>Cảm ơn bạn đã sử dụng dịch vụ của Kho phần mềm!</p>
        </div>
        """
        return await self.send_email(to_email, subject, html)

    async def send_license_delivery(
        self,
        to_email: str,
        product_name: str,
        plan_name: str,
        license_key: str,
        max_devices: int,
        expires_at: datetime | None,
    ):
        product_name, plan_name, license_key = map(escape, (product_name, plan_name, license_key))
        subject = f"Giấy phép bản quyền phần mềm: {product_name}"
        expire_str = expires_at.strftime("%d/%m/%Y") if expires_at else "Vĩnh viễn (Trọn đời)"
        portal_url = escape(str(get_settings().frontend_url).rstrip("/") + "/tai-khoan", quote=True)
        html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e5e5e5; border-radius: 8px;">
            <h2 style="color: #2563eb;">Kích hoạt bản quyền thành công!</h2>
            <p>Chào bạn, bạn vừa mua thành công bản quyền phần mềm <strong>{product_name}</strong> ({plan_name}).</p>
            <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 15px; margin: 15px 0; text-align: center;">
                <span style="font-size: 13px; color: #64748b;">MÃ KÍCH HOẠT (LICENSE KEY):</span>
                <div style="font-family: monospace; font-size: 18px; font-weight: bold; color: #0f172a; margin-top: 6px;">
                    {license_key}
                </div>
            </div>
            <ul>
                <li>Thời hạn sử dụng: <strong>{expire_str}</strong></li>
                <li>Số thiết bị cho phép: <strong>{max_devices} máy</strong></li>
            </ul>
            <p>Vui lòng giữ bảo mật mã kích hoạt này và không chia sẻ cho người khác.</p>
            <p><a href="{portal_url}">Mở thư viện để tải bộ cài và quản lý bản quyền</a></p>
        </div>
        """
        return await self.send_email(to_email, subject, html)

    async def send_renewal_reminder(
        self,
        to_email: str,
        product_name: str,
        license_key: str,
        days_left: int,
        expires_at: datetime,
        idempotency_key: str | None = None,
    ):
        product_name, license_key = escape(product_name), escape(license_key)
        subject = f"Nhắc gia hạn bản quyền {product_name} (mốc {days_left} ngày)"
        html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e5e5e5; border-radius: 8px;">
            <h2 style="color: #ea580c;">Bản quyền sắp hết hạn!</h2>
            <p>Giấy phép phần mềm <strong>{product_name}</strong> của bạn sẽ hết hạn vào ngày <strong>{expires_at.strftime('%d/%m/%Y')}</strong>. Đây là thông báo theo mốc nhắc {days_left} ngày trước hạn.</p>
            <p>Mã Key: <code>{license_key}</code></p>
            <p>Hãy truy cập vào cửa hàng và gia hạn ngay để không bị gián đoạn tính năng nhé!</p>
        </div>
        """
        return await self.send_email(to_email, subject, html, idempotency_key=idempotency_key)


email_service = EmailService()
