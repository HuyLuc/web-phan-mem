import logging
from datetime import datetime
from typing import Any

from app.settings_service import settings_service

logger = logging.getLogger("email_service")


class EmailService:
    """Service gửi email giao dịch, hỗ trợ mock/logger và HTTP API (Resend/Brevo)."""

    def __init__(self):
        self.sent_emails: list[dict[str, Any]] = []

    async def send_email(self, to_email: str, subject: str, body_html: str, body_text: str | None = None) -> bool:
        record = {
            "to": to_email,
            "subject": subject,
            "body_html": body_html,
            "body_text": body_text or body_html,
            "sent_at": datetime.now(),
        }
        self.sent_emails.append(record)
        logger.info(f"📧 [EmailService] Gửi email đến: {to_email} | Tiêu đề: {subject}")
        # Trong môi trường production, có thể đọc api_key từ settings_service và gửi qua Resend / Brevo API
        return True

    async def send_deposit_receipt(self, to_email: str, amount_vnd: int, balance_after_vnd: int, code: str):
        subject = f"Biên nhận nạp tiền thành công: {code}"
        html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e5e5e5; border-radius: 8px;">
            <h2 style="color: #16a34a;">Nạp tiền vào ví thành công!</h2>
            <p>Hệ thống đã khớp lệnh nạp tiền tự động qua VietQR cho tài khoản <strong>{to_email}</strong>.</p>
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
        subject = f"Giấy phép bản quyền phần mềm: {product_name}"
        expire_str = expires_at.strftime("%d/%m/%Y") if expires_at else "Vĩnh viễn (Trọn đời)"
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
    ):
        subject = f"Nhắc nhở: Bản quyền {product_name} sẽ hết hạn trong {days_left} ngày"
        html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e5e5e5; border-radius: 8px;">
            <h2 style="color: #ea580c;">Bản quyền sắp hết hạn!</h2>
            <p>Giấy phép phần mềm <strong>{product_name}</strong> của bạn sẽ hết hạn vào ngày <strong>{expires_at.strftime('%d/%m/%Y')}</strong> (còn {days_left} ngày).</p>
            <p>Mã Key: <code>{license_key}</code></p>
            <p>Hãy truy cập vào cửa hàng và gia hạn ngay để không bị gián đoạn tính năng nhé!</p>
        </div>
        """
        return await self.send_email(to_email, subject, html)


email_service = EmailService()
