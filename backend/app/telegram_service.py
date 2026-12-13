import hashlib
import time
from html import escape
import httpx
from loguru import logger

from .config import get_settings

# Bộ nhớ lưu cache các cảnh báo gần nhất để debounce (tránh spam)
_recent_alerts: dict[str, float] = {}
DEBOUNCE_SECONDS = 300  # 5 phút không gửi lặp lại cùng một cảnh báo
MAX_RECENT_ALERTS = 1024
MAX_INFLIGHT_ALERTS = 4


def safe(value, limit=150):
    return escape(str(value)[:limit], quote=True)


def fingerprint(*values):
    return hashlib.sha256(repr(values).encode()).hexdigest()


class TelegramService:
    def __init__(self):
        self._inflight = 0

    def _get_credentials(self) -> tuple[str | None, str | None]:
        cfg = get_settings()
        return cfg.telegram_bot_token, cfg.telegram_chat_id

    async def send_raw_alert(self, text: str, force: bool = False, *, dedupe_key: str | None = None) -> bool:
        """Gửi cảnh báo raw qua Telegram Bot API với cơ chế debounce."""
        bot_token, chat_id = self._get_credentials()
        if not bot_token or not chat_id:
            logger.debug("Telegram alert skipped: bot_token or chat_id not configured.")
            return False

        # Kiểm tra debounce
        msg_hash = dedupe_key or fingerprint(text.strip())
        now = time.monotonic()
        for key, timestamp in list(_recent_alerts.items()):
            if now - timestamp >= DEBOUNCE_SECONDS:
                del _recent_alerts[key]
        if not force and msg_hash in _recent_alerts:
            last_sent = _recent_alerts[msg_hash]
            if now - last_sent < DEBOUNCE_SECONDS:
                logger.debug(f"Telegram alert debounced (suppressed within {DEBOUNCE_SECONDS}s).")
                return False

        if self._inflight >= MAX_INFLIGHT_ALERTS:
            logger.warning("telegram_alert_capacity_reached")
            return False
        while len(_recent_alerts) >= MAX_RECENT_ALERTS:
            del _recent_alerts[next(iter(_recent_alerts))]
        _recent_alerts[msg_hash] = now
        self._inflight += 1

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
                    logger.warning("telegram_delivery_failed status={}", res.status_code)
                    _recent_alerts.pop(msg_hash, None)
                    return False
        except Exception as e:
            logger.warning("telegram_delivery_failed type={}", type(e).__name__)
            _recent_alerts.pop(msg_hash, None)
            return False
        finally:
            self._inflight -= 1

    async def alert_server_error(self, trace_id: str, method: str, path: str, error_msg: str, client_ip: str = "Unknown"):
        """Cảnh báo lỗi 500 unhandled exception."""
        text = (
            f"🚨 <b>[CRITICAL] Server Internal Error 500</b>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"• <b>Trace ID:</b> <code>{safe(trace_id, 48)}</code>\n"
            f"• <b>Request:</b> <code>{safe(method, 16)} {safe(path, 120)}</code>\n"
            f"• <b>Client IP:</b> <code>{safe(client_ip, 64)}</code>\n"
            f"• <b>Error:</b> <code>{safe(error_msg, 160)}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"<i>Vui lòng kiểm tra log chi tiết với mã Trace ID trên.</i>"
        )
        return await self.send_raw_alert(text, dedupe_key=fingerprint('server', method, path, error_msg))

    async def alert_webhook_unmatched(self, provider: str, external_tx_ref: str, amount: int, raw_content: str):
        """Cảnh báo webhook ngân hàng chuyển tiền sai cú pháp / không khớp đơn."""
        text = (
            f"⚠️ <b>[CẢNH BÁO] Webhook VietQR Không Khớp (UNMATCHED)</b>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"• <b>Cổng:</b> {safe(provider, 32)}\n"
            f"• <b>Mã GD:</b> <code>{safe(external_tx_ref)}</code>\n"
            f"• <b>Số tiền:</b> {amount:,.0f} VND\n"
            f"• <b>Nội dung CK:</b> <code>{safe(raw_content)}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"<i>Cần kiểm tra trên Admin Panel để đối soát và cộng ví thủ công cho khách!</i>"
        )
        return await self.send_raw_alert(text, dedupe_key=fingerprint('webhook', provider, external_tx_ref))

    async def alert_client_error(self, trace_id: str, source: str, error_summary: str, os_info: str | None = None, app_version: str | None = None):
        """Cảnh báo lỗi gửi từ Desktop App Tauri hoặc Web Client."""
        text = (
            f"🖥️ <b>[BÁO CÁO LỖI] Sự Cố Client Ứng Dụng</b>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"• <b>Mã tra cứu:</b> <code>{safe(trace_id, 48)}</code>\n"
            f"• <b>Nguồn:</b> {safe(source, 20)}\n"
            f"• <b>Phiên bản:</b> {safe(app_version or 'N/A', 30)}\n"
            f"• <b>Hệ điều hành:</b> {safe(os_info or 'N/A', 100)}\n"
            f"• <b>Mô tả lỗi:</b> <code>{safe(error_summary, 300)}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━\n"
            f"<i>Đã lưu vào danh sách lỗi cần điều tra.</i>"
        )
        return await self.send_raw_alert(text, dedupe_key=fingerprint('client', source, app_version, os_info, error_summary))


telegram_service = TelegramService()
