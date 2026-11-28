import hashlib
import time
from typing import Any
import httpx
from loguru import logger

from .config import get_settings

# Bộ nhớ lưu cache các cảnh báo gần nhất để debounce (tránh spam)
_recent_alerts: dict[str, float] = {}
DEBOUNCE_SECONDS = 300  # 5 phút không gửi lặp lại cùng một cảnh báo


class TelegramService:
    def __init__(self):
        self._client: httpx.AsyncClient | None = None

    def _get_credentials(self) -> tuple[str | None, str | None]:
        cfg = get_settings()
        return cfg.telegram_bot_token, cfg.telegram_chat_id

    async def send_raw_alert(self, text: str, force: bool = False) -> bool:
        """Gửi cảnh báo raw qua Telegram Bot API với cơ chế debounce."""
        bot_token, chat_id = self._get_credentials()
        if not bot_token or not chat_id:
            logger.debug("Telegram alert skipped: bot_token or chat_id not configured.")
            return False

        # Kiểm tra debounce
        msg_hash = hashlib.md5(text.strip().encode()).hexdigest()
        now = time.time()
        if not force and msg_hash in _recent_alerts:
            last_sent = _recent_alerts[msg_hash]
            if now - last_sent < DEBOUNCE_SECONDS:
                logger.debug(f"Telegram alert debounced (suppressed within {DEBOUNCE_SECONDS}s).")
                return False

        _recent_alerts[msg_hash] = now

        url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        }

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(url, json=payload)
                if res.status_code == 200:
                    logger.info("Telegram alert sent successfully.")
                    return True
                else:
                    logger.warning(f"Failed to send Telegram alert: {res.status_code} - {res.text}")
                    return False
        except Exception as e:
            logger.error(f"Error connecting to Telegram API: {e}")
            return False

    async def alert_server_error(self, trace_id: str, method: str, path: str, error_msg: str, client_ip: str = "Unknown"):
        """Cảnh báo lỗi 500 unhandled exception."""
        text = (
            f"🚨 <b>[CRITICAL] Server Internal Error 500</b>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"• <b>Trace ID:</b> <code>{trace_id}</code>\n"
            f"• <b>Request:</b> <code>{method} {path}</code>\n"
            f"• <b>Client IP:</b> <code>{client_ip}</code>\n"
            f"• <b>Error:</b> <code>{error_msg[:300]}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"<i>Vui lòng kiểm tra log chi tiết với mã Trace ID trên.</i>"
        )
        return await self.send_raw_alert(text)

    async def alert_webhook_unmatched(self, provider: str, external_tx_ref: str, amount: int, raw_content: str):
        """Cảnh báo webhook ngân hàng chuyển tiền sai cú pháp / không khớp đơn."""
        text = (
            f"⚠️ <b>[CẢNH BÁO] Webhook VietQR Không Khớp (UNMATCHED)</b>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"• <b>Cổng:</b> {provider}\n"
            f"• <b>Mã GD:</b> <code>{external_tx_ref}</code>\n"
            f"• <b>Số tiền:</b> {amount:,.0f} VND\n"
            f"• <b>Nội dung CK:</b> <code>{raw_content}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"<i>Cần kiểm tra trên Admin Panel để đối soát và cộng ví thủ công cho khách!</i>"
        )
        return await self.send_raw_alert(text)

    async def alert_client_error(self, trace_id: str, source: str, error_summary: str, os_info: str | None = None, app_version: str | None = None):
        """Cảnh báo lỗi gửi từ Desktop App Tauri hoặc Web Client."""
        text = (
            f"🖥️ <b>[BÁO CÁO LỖI] Sự Cố Client Ứng Dụng</b>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"• <b>Mã tra cứu:</b> <code>{trace_id}</code>\n"
            f"• <b>Nguồn:</b> {source}\n"
            f"• <b>Phiên bản:</b> {app_version or 'N/A'}\n"
            f"• <b>Hệ điều hành:</b> {os_info or 'N/A'}\n"
            f"• <b>Mô tả lỗi:</b> <code>{error_summary[:300]}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"<i>Đã lưu vào danh sách lỗi cần điều tra.</i>"
        )
        return await self.send_raw_alert(text)


telegram_service = TelegramService()
