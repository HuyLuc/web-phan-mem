"""Send one requested test email from a UTF-8 source file (never shell-piped text)."""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from app.email_service import email_service


async def main(recipient: str):
    if not email_service.is_configured():
        raise SystemExit('Email configuration is not ready.')
    subject = 'NOVIX — Kiểm tra logo HTTPS đã sửa'
    content = '''<p>Xin chào bạn,</p>
<p>Đây là thư kiểm tra kết nối gửi email từ website <strong>NOVIX</strong> qua Brevo.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background-color:#edf5ff;border-left:3px solid #0066ff;"><tr><td style="padding:16px 20px;">
<strong style="color:#0052cc;">Kết nối gửi thư đã hoạt động</strong><br>
Tiếng Việt đầy đủ dấu: Đặt lại mật khẩu · Bản quyền phần mềm · Thông báo tài khoản.
</td></tr></table>
<p>Các email giao dịch sẽ sử dụng bố cục thống nhất, nội dung rõ ràng và nhận diện thương hiệu NOVIX.</p>
<p>Bạn không cần thực hiện thao tác nào với thư kiểm tra này.</p>
<p>Trân trọng,<br><strong>Đội ngũ NOVIX</strong></p>'''
    accepted = await email_service.send_email(recipient, subject, content)
    print('Provider accepted test email:', accepted)
    if not accepted:
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--to', required=True)
    args = parser.parse_args()
    asyncio.run(main(args.to))
