"""Check local email readiness without printing credentials or sending messages."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from app.config import get_settings
from app.email_service import email_service

if __name__ == '__main__':
    settings = get_settings()
    print('Email provider:', settings.email_provider)
    required = ['EMAIL_FROM']
    if settings.email_provider == 'brevo':
        required.append('BREVO_API_KEY')
    elif settings.email_provider == 'resend':
        required.append('RESEND_API_KEY')
    elif settings.email_provider == 'smtp':
        required.append('SMTP_HOST')
    missing = [name for name in required if not getattr(settings, name.lower())]
    if email_service.is_configured():
        print('Required local settings are present. No email was sent.')
        print('Verify the sender/domain in the provider dashboard before a live delivery test.')
    else:
        print('Email is not ready. Missing settings:', ', '.join(missing) or 'an enabled email provider')
        sys.exit(1)
