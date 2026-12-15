#!/usr/bin/env bash
# Run interactively as the NOVIX deployment owner. Secrets are never echoed.
set -euo pipefail
umask 077
printf 'Luu khoa payOS cho NOVIX. Copy truc tiep tu kenh payOS cua NOVIX.\n'
read -r -p 'Client ID: ' PAYOS_CLIENT_ID
read -r -s -p 'API Key (an khi nhap): ' PAYOS_API_KEY
printf '\n'
read -r -s -p 'Checksum Key (an khi nhap): ' PAYOS_CHECKSUM_KEY
printf '\n'
export PAYOS_CLIENT_ID PAYOS_API_KEY PAYOS_CHECKSUM_KEY
python3 - <<'PY'
import os
from pathlib import Path

target = Path('/opt/novix/production.env')
assert target.exists(), 'NOVIX production environment is missing'
updates = {key: os.environ[key].strip() for key in ('PAYOS_CLIENT_ID', 'PAYOS_API_KEY', 'PAYOS_CHECKSUM_KEY')}
for key, value in updates.items():
    assert len(value) >= 16 and not any(c.isspace() for c in value), 'Invalid or incomplete ' + key
values = dict(line.split('=', 1) for line in target.read_text().splitlines() if line and not line.startswith('#'))
values.update(updates)
# Integration is enabled only after the backend migration and SDK checks pass.
values.setdefault('PAYMENT_PROVIDER', 'bank')
fd = os.open(str(target) + '.payos-tmp', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w') as stream:
    for key, value in values.items():
        stream.write(f'{key}={value}\n')
os.replace(str(target) + '.payos-tmp', target)
print('Da luu 3 khoa payOS an toan. Chua tao giao dich hay chuyen tien.')
PY
unset PAYOS_CLIENT_ID PAYOS_API_KEY PAYOS_CHECKSUM_KEY
