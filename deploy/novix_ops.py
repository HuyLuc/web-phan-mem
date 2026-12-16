"""NOVIX host operations. Run as ubuntu via systemd, never from a public route."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROOT = Path('/opt/novix')
OPS = ROOT / 'operations'
DAILY = ROOT / 'backups/daily'
KEY = OPS / 'backup.key'
MANAGED = re.compile(r'ci-[0-9]{10}-[0-9a-f]{12}')
DUMP = re.compile(r'novix-[0-9]{8}T[0-9]{6}Z\.dump\.fernet')
MAGIC = b'NOVIX-PG16-CUSTOM-v1\n'
SITE = 'https://thieuhuyluc.cv'
PG = 'novix-postgres-1'


def run(*args, data=None, timeout=120):
    return subprocess.run(args, input=data, capture_output=True, timeout=timeout, check=True).stdout


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(data)
        out.flush()
        os.fsync(out.fileno())
    os.replace(out.name, path)


def cipher():
    from cryptography.fernet import Fernet
    if KEY.stat().st_mode & 0o077:
        raise RuntimeError('Backup key permissions')
    return Fernet(KEY.read_bytes())


def decrypt(path):
    payload = path.read_bytes()
    if not payload.startswith(MAGIC):
        raise ValueError('Invalid backup header')
    return cipher().decrypt(payload[len(MAGIC):])


def dumps():
    return sorted(p for p in DAILY.iterdir() if DUMP.fullmatch(p.name) and p.is_file() and not p.is_symlink())


def backup():
    DAILY.mkdir(mode=0o700, exist_ok=True)
    encoder = cipher()
    data = run('docker', 'exec', PG, 'pg_dump', '-U', 'novix', '-d', 'novix',
               '--no-owner', '--no-acl', '-Fc', timeout=600)
    if len(data) < 1000 or not data.startswith(b'PGDMP'):
        raise ValueError('No valid dump')
    run('docker', 'exec', '-i', PG, 'pg_restore', '--list', data=data)
    filename = datetime.now(timezone.utc).strftime('novix-%Y%m%dT%H%M%SZ.dump.fernet')
    path = DAILY / filename
    atomic(path, MAGIC + encoder.encrypt(data))
    if decrypt(path) != data:
        raise ValueError('Backup integrity failure')
    atomic(OPS / 'backup.ok', filename.encode())
    print('Verified encrypted dump', filename)
    for expired in dumps()[:-30]:
        expired.unlink()


def sql(container, database, statement):
    return run('docker', 'exec', container, 'psql', '-XAt', '-v', 'ON_ERROR_STOP=1',
               '-U', 'novix', '-d', database, '-c', statement).strip()


def drill():
    data = decrypt(dumps()[-1])
    # Never expose the recovery instance to a network or mount a production volume.
    name = 'novix-drill-' + os.urandom(6).hex()
    image = run('docker', 'inspect', PG, '--format={{.Image}}').decode().strip()
    run('docker', 'run', '-d', '--rm', '--name', name, '--network', 'none', '--memory=320m',
        '--tmpfs', '/var/lib/postgresql/data:rw,size=160m', '-e', 'POSTGRES_USER=novix',
        '-e', 'POSTGRES_DB=restore_check', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', image)
    try:
        for _ in range(60):
            try:
                run('docker', 'exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'novix', '-d', 'restore_check')
                break
            except subprocess.CalledProcessError:
                time.sleep(1)
        else:
            raise TimeoutError('Restore container not ready')
        run('docker', 'exec', '-i', name, 'pg_restore', '--exit-on-error', '--single-transaction',
            '--no-owner', '--no-acl', '-U', 'novix', '-d', 'restore_check', data=data, timeout=600)
        value = sql(name, 'restore_check', """
            SELECT version_num, (SELECT count(*) FROM users), (SELECT count(*) FROM orders),
                   (SELECT count(*) FROM licenses), (SELECT count(*) FROM wallets),
                   (SELECT coalesce(sum(balance_vnd),0) FROM wallets),
                   (SELECT count(*) FROM wallet_transactions) FROM alembic_version""")
        if not value or value.split(b'|')[0] != sql(PG, 'novix', 'SELECT version_num FROM alembic_version'):
            raise ValueError('Schema mismatch')
        if sql(name, 'restore_check', """SELECT count(*) FROM wallets w WHERE w.balance_vnd <>
               (SELECT coalesce(sum(amount_vnd),0) FROM wallet_transactions t WHERE t.user_id=w.user_id)""") != b'0':
            raise ValueError('Ledger mismatch')
        atomic(OPS / 'drill.ok', hashlib.sha256(value).hexdigest().encode())
        print('Isolated restore verified: schema, users, orders, licenses, wallets, ledger')
    finally:
        run('docker', 'stop', '-t', '5', name)


def expired_dirs(base, keep, protected, now):
    base = base.resolve(strict=True)
    items = sorted((p for p in base.iterdir() if MANAGED.fullmatch(p.name)
                    and not p.is_symlink() and p.is_dir()), reverse=True)
    for item in items[keep:]:
        if item.resolve().parent == base and item not in protected and now - item.stat().st_mtime > 7 * 86400:
            yield item


def cleanup(apply):
    import fcntl
    with (ROOT / 'automation/deploy.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        current = (ROOT / 'current').resolve(strict=True)
        if current.parent != ROOT / 'releases':
            raise ValueError('Unexpected active directory')
        for base, keep in [('releases', 5), ('backups', 30)]:
            for item in expired_dirs(ROOT / base, keep, {current, ROOT / 'backups' / current.name}, time.time()):
                print('Removing' if apply else 'Would remove', item.name)
                if apply:
                    shutil.rmtree(item)
        # Only remove CI tags for this backend. Never prune unrelated Docker resources.
        images = run('docker', 'image', 'ls', 'novix-backend', '--format={{.Tag}}').decode().splitlines()
        protected = set(run('docker', 'ps', '-a', '--format={{.Image}}').decode().splitlines())
        for tag in sorted(filter(MANAGED.fullmatch, images), reverse=True)[5:]:
            image = 'novix-backend:' + tag
            if image not in protected and int(tag.split('-')[1]) < time.time() - 7 * 86400:
                print('Expired image', tag)
                if apply:
                    run('docker', 'image', 'rm', image)


def telegram(text):
    config = OPS / 'telegram.json'
    if not config.is_file() or config.stat().st_mode & 0o077:
        return False
    settings = json.loads(config.read_text())
    token, chat = settings.get('bot_token'), settings.get('chat_id')
    if not token or not chat:
        return False
    body = urllib.parse.urlencode(dict(chat_id=chat, text=text)).encode()
    with urllib.request.urlopen(f'https://api.telegram.org/bot{token}/sendMessage', data=body, timeout=10) as response:
        return json.load(response).get('ok') is True


def stale(path, hours):
    return not path.is_file() or time.time() - path.stat().st_mtime > hours * 3600


def issues():
    errors = []
    try:
        with urllib.request.urlopen(SITE + '/api/v1/health', timeout=8) as response:
            if json.load(response).get('status') != 'ok':
                raise ValueError()
        with urllib.request.urlopen(SITE + '/', timeout=8) as response:
            if b'id="root"' not in response.read(102400):
                raise ValueError()
    except Exception:
        errors.append('Website hoặc API không phản hồi')
    for service in ['backend', 'postgres', 'minio']:
        try:
            if run('docker', 'inspect', f'novix-{service}-1', '--format={{.State.Health.Status}}',
                   timeout=5).strip() != b'healthy':
                raise ValueError()
        except Exception:
            errors.append('Lỗi dịch vụ ' + service)
    disk = shutil.disk_usage(ROOT)
    if disk.free < max(3 * 1024**3, disk.total * 0.15):
        errors.append('Dung lượng đĩa thấp')
    if int(re.search(r'MemAvailable:\s+(\d+)', Path('/proc/meminfo').read_text())[1]) < 150 * 1024:
        errors.append('RAM khả dụng dưới 150 MiB')
    if os.getloadavg()[1] > 2 * (os.cpu_count() or 1):
        errors.append('Tải hệ thống cao trong 5 phút')
    for name, hours, label in [('backup', 26, 'sao lưu'), ('drill', 8 * 24, 'thử khôi phục'),
                               ('reconcile', 0.5, 'đối soát payOS'), ('sync', 72, 'đồng bộ Windows')]:
        if stale(OPS / (name + '.ok'), hours):
            errors.append('Quá hạn ' + label)
    for task in ('backup', 'drill', 'cleanup', 'reconcile'):
        if (OPS / (task + '.error')).exists():
            errors.append('Kiểm tra tác vụ ' + task)
    return errors


def publish_status(errors):
    def timestamp(name):
        path = OPS / (name + '.ok')
        if path.exists():
            return datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat()

    status = dict(checked_at=datetime.now(timezone.utc).isoformat(), issues=errors,
                  disk_free_gib=round(shutil.disk_usage(ROOT).free / 1024**3, 1),
                  ram_free_mib=int(re.search(r'MemAvailable:\s+(\d+)', Path('/proc/meminfo').read_text())[1]) // 1024,
                  backup_at=timestamp('backup'), sync_at=timestamp('sync'), reconcile_at=timestamp('reconcile'))
    # Only the sanitized snapshot crosses into the app. No host mount or Docker socket.
    writer = """import sys, tempfile, os
from app.config import get_settings
directory = get_settings().log_dir
with tempfile.NamedTemporaryFile(dir=directory, delete=False) as out:
    out.write(sys.stdin.buffer.read())
os.replace(out.name, directory / 'ops-status.json')
"""
    run('docker', 'exec', '-i', 'novix-backend-1', 'python', '-c', writer,
        data=json.dumps(status).encode(), timeout=10)


def monitor():
    errors = issues()
    try:
        publish_status(errors)
    except (OSError, subprocess.SubprocessError):
        print('Dashboard snapshot unavailable', file=sys.stderr)
    state = OPS / 'alert.json'
    last = json.loads(state.read_text()) if state.exists() else {'issues': [], 'sent': 0}
    if errors != last['issues'] or (errors and time.time() - last['sent'] >= 3600):
        message = 'NOVIX thieuhuyluc.cv\n' + ('\n'.join(errors) or 'Đã hoạt động bình thường.')
        if telegram(message):
            atomic(state, json.dumps(dict(issues=errors, sent=time.time())).encode())
    print('Monitor:', ', '.join(errors) or 'OK')


def reconcile():
    data = run('docker', 'exec', 'novix-backend-1', 'python', '-m', 'app.cli',
               'reconcile-payos', '--apply', timeout=270)
    stats = json.loads(data)
    print('payOS checked', stats['checked'], 'credited', stats['credited'])
    atomic(OPS / 'reconcile.ok', data)


def main():
    parser = argparse.ArgumentParser()
    commands = dict(backup=backup, drill=drill, monitor=monitor, reconcile=reconcile)
    parser.add_argument('job', choices=[*commands, 'cleanup'])
    parser.add_argument('--apply', action='store_true', help='Remove expired CI files during cleanup')
    args = parser.parse_args()
    marker = OPS / (args.job + '.error')
    try:
        if args.job == 'cleanup':
            cleanup(args.apply)
        else:
            commands[args.job]()
        marker.unlink(missing_ok=True)
    except Exception as exc:
        atomic(marker, type(exc).__name__.encode())
        print('NOVIX', args.job, 'failed:', type(exc).__name__, file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    os.umask(0o077)
    main()
