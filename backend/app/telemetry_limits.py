"""Atomic database quotas shared by workers, plus a small pre-parse body cap."""
import hashlib
import time

from fastapi import HTTPException
from sqlalchemy import case, delete, or_
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from starlette.responses import JSONResponse

from .models import ApiRateBucket

MAX_TELEMETRY_BODY_BYTES = 32768
# Fixed windows, shared across processes. Global rows are always acquired first.
GLOBAL_LIMITS = ((60, 30), (86400, 1000))
IDENTITY_LIMITS = ((60, 5), (86400, 20))


async def admit_telemetry(session, request, user=None):
    now = int(time.time())
    insert = pg_insert if session.bind.dialect.name == 'postgresql' else sqlite_insert
    identities = [('global', GLOBAL_LIMITS)]
    address = request.client.host if request.client else 'unknown'
    # Forwarded headers are only consumed by the trusted reverse proxy/Uvicorn.
    identities.append(('ip:' + hashlib.sha256(address.encode()).hexdigest(), IDENTITY_LIMITS))
    if user is not None:
        identities.append(('user:' + str(user.id), IDENTITY_LIMITS))
    for identity, limits in identities:
        for seconds, limit in limits:
            start = now // seconds * seconds
            key = f'{seconds}:{identity}'
            stmt = insert(ApiRateBucket).values(key=key, window_start=start, count=1, expires_at=start + 2 * seconds)
            stmt = stmt.on_conflict_do_update(
                index_elements=[ApiRateBucket.key],
                set_={'window_start': start, 'expires_at': start + 2 * seconds,
                      'count': case((ApiRateBucket.window_start == start, ApiRateBucket.count + 1), else_=1)},
                where=or_(ApiRateBucket.window_start != start, ApiRateBucket.count < limit),
            ).returning(ApiRateBucket.key)
            if await session.scalar(stmt) is None:
                raise HTTPException(429, 'Bạn đã gửi nhiều báo cáo. Vui lòng thử lại sau.',
                                    headers={'Retry-After': str(start + seconds - now)})
    await session.execute(delete(ApiRateBucket).where(ApiRateBucket.expires_at <= now))
    # The caller commits admission and report together; rejection rolls both back.


class TelemetryBodyLimitMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or scope.get('method') != 'POST' or scope.get('path', '').rstrip('/') != '/api/v1/telemetry/client-error':
            return await self.app(scope, receive, send)
        headers = dict(scope.get('headers', []))
        try:
            too_large = int(headers.get(b'content-length', b'0')) > MAX_TELEMETRY_BODY_BYTES
        except ValueError:
            too_large = False
        chunks, size = [], 0
        while not too_large:
            message = await receive()
            if message['type'] == 'http.disconnect':
                return
            chunk = message.get('body', b'')
            size += len(chunk)
            if size > MAX_TELEMETRY_BODY_BYTES:
                too_large = True
                break
            chunks.append(chunk)
            if not message.get('more_body', False):
                break
        if too_large:
            response = JSONResponse({'detail': 'Báo cáo vượt giới hạn 32 KiB.'}, status_code=413)
            return await response(scope, receive, send)
        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {'type': 'http.request', 'body': b''.join(chunks), 'more_body': False}
            return await receive()

        return await self.app(scope, replay, send)
