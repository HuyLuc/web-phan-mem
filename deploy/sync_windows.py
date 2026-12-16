"""Pull encrypted NOVIX dumps over pinned Windows OpenSSH, under the signed-in user."""
import ctypes
from ctypes import wintypes
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from cryptography.fernet import Fernet

BASE = Path(os.environ['LOCALAPPDATA']) / 'NOVIX' / 'Backups'
SECRET = BASE / 'recovery.dpapi'
PATTERN = re.compile(r'novix-[0-9]{8}T[0-9]{6}Z\.dump\.fernet')
MAGIC = b'NOVIX-PG16-CUSTOM-v1\n'
SSH = Path(os.environ['SystemRoot']) / 'System32/OpenSSH/ssh.exe'


class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('data', ctypes.c_void_p)]


def dpapi(data, protect):
    buf = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.addressof(buf))
    result = Blob()
    method = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    if not method(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(result.data))


def ssh(command):
    return subprocess.run([str(SSH), '-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
                           '-o', 'ConnectTimeout=12', 'ubuntu@52.220.94.9', command],
                          stdin=subprocess.DEVNULL, capture_output=True, timeout=300, check=True,
                          creationflags=subprocess.CREATE_NO_WINDOW).stdout


def verify(data, cipher):
    if not data.startswith(MAGIC) or not cipher.decrypt(data[len(MAGIC):]).startswith(b'PGDMP'):
        raise ValueError('Invalid backup')


def sync():
    if not SECRET.exists():
        if '--enroll' not in sys.argv:
            raise RuntimeError('Missing recovery key')
        key = ssh('cat /opt/novix/operations/backup.key')
        Fernet(key)
        with SECRET.open('xb') as out:
            out.write(dpapi(key, True))
    cipher = Fernet(dpapi(SECRET.read_bytes(), False))
    remote = '/opt/novix/backups/daily'
    lines = ssh(f'cd {remote} && sha256sum novix-*.dump.fernet').decode('ascii').splitlines()
    if not lines:
        raise RuntimeError('No remote backup')
    fetched = 0
    for line in sorted(lines, key=lambda item: item.split()[-1]):
        digest, name = line.split()
        if not PATTERN.fullmatch(name):
            raise ValueError('Unexpected backup filename')
        local = BASE / name
        if local.is_file() and hashlib.sha256(local.read_bytes()).hexdigest() == digest:
            continue
        data = ssh(f'cat {remote}/{name}')
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Transfer mismatch')
        verify(data, cipher)
        tmp = BASE / (name + '.part')
        tmp.write_bytes(data)
        tmp.replace(local)
        fetched += 1
    verify(local.read_bytes(), cipher)
    ssh('umask 077; touch /opt/novix/operations/sync.ok')
    files = sorted(p for p in BASE.iterdir() if PATTERN.fullmatch(p.name) and not p.is_symlink())
    for expired in files[:-30]:
        expired.unlink()
    return dict(latest=local.name, downloaded=fetched, verified=True)


def once():
    try:
        state = sync()
    except Exception as exc:
        state = dict(verified=False, error=type(exc).__name__)
    state['checked'] = datetime.now().astimezone().isoformat(timespec='seconds')
    (BASE / 'status.json').write_text(json.dumps(state, indent=2))
    if sys.stdout:
        print(json.dumps(state))
    return state['verified']


if __name__ == '__main__':
    BASE.mkdir(parents=True, exist_ok=True)
    sys.exit(0 if once() else 1)
