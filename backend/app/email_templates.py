"""Shared, UTF-8 email layout using email-client-friendly tables and inline styles."""
from html import escape
from html.parser import HTMLParser
from pathlib import Path

LOGO_NAME = 'novix-email-logo.png'
LOGO_PATH = Path(__file__).parent / 'assets' / LOGO_NAME


class _PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ('p', 'div', 'br', 'h1', 'h2', 'li', 'tr'):
            self.parts.append('\n')
        if tag == 'a':
            href = dict(attrs).get('href', '')
            if href.startswith(('https://', 'http://')):
                self.parts.append(f' {href} ')

    def handle_data(self, data):
        self.parts.append(data)


def plain_text(html: str) -> str:
    parser = _PlainText()
    parser.feed(html)
    return '\n'.join(line.strip() for line in ''.join(parser.parts).splitlines() if line.strip())


def email_layout(subject: str, content: str, logo_url: str | None = None) -> str:
    title = escape(subject)
    logo = (f'<td width="64" valign="middle"><img src="{escape(logo_url, quote=True)}" width="52" height="56" alt="NOVIX" style="display:block;border:0;width:52px;height:56px;"></td>' if logo_url else '')
    return f'''<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title></head>
<body style="margin:0;padding:0;background-color:#f2f6fc;color:#14213d;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f6fc;"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #dce6f5;border-radius:16px;">
<tr><td style="padding:28px;border-top:4px solid #0066ff;border-bottom:1px solid #e5edf8;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
{logo}
<td valign="middle"><span style="font-size:28px;font-weight:700;letter-spacing:4px;color:#101c36;">NOVIX</span><br>
<span style="font-size:9px;letter-spacing:1.7px;color:#637490;">SOFTWARE. SIMPLIFIED.</span></td></tr></table></td></tr>
<tr><td style="padding:28px 28px 12px;"><p style="margin:0 0 12px;font-size:11px;letter-spacing:1.5px;font-weight:700;color:#0066ff;">THÔNG BÁO TỪ NOVIX</p>
<h1 style="margin:0;font-size:28px;line-height:1.35;letter-spacing:-0.5px;color:#101c36;">{title}</h1>
<table role="presentation" width="44" cellpadding="0" cellspacing="0" style="margin-top:20px;"><tr><td height="3" style="background-color:#0066ff;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
<tr><td style="padding:4px 28px 28px;font-size:15px;line-height:1.75;overflow-wrap:anywhere;word-break:break-word;">{content}</td></tr>
<tr><td style="padding:20px 28px;border-top:1px solid #e5edf8;background-color:#f8faff;font-size:12px;line-height:1.7;color:#637490;">
<strong style="color:#243858;">NOVIX · Phần mềm phù hợp. Trải nghiệm trọn vẹn.</strong><br>
Đây là email tự động. Vui lòng không trả lời trực tiếp email này.<br>
Tên miền gửi thư: thieuhuyluc.cv</td></tr>
</table></td></tr></table></body></html>'''
