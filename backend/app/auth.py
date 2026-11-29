import hashlib
import secrets
from collections import deque
from datetime import datetime, timedelta, timezone
from time import monotonic
from uuid import UUID

import httpx
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.id_token import verify_oauth2_token
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .config import get_settings
from .db import get_session
from .models import RefreshSession, User, Wallet

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)
hasher = PasswordHasher()
dummy_hash = hasher.hash(secrets.token_hex(32))
attempts: dict[str, deque[float]] = {}
cookie_path = "/api/v1/auth"


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    challenge: str = Field(default="", max_length=2048)


class Registration(Credentials):
    full_name: str = Field(min_length=1, max_length=150, pattern=r".*\S.*")
    password: str = Field(min_length=10, max_length=128)
    referral_code: str | None = Field(default=None, max_length=32)


class GoogleCredential(BaseModel):
    credential: str = Field(min_length=1, max_length=8192)


def signature_key():
    key = get_settings().jwt_secret_key
    if not key:
        raise HTTPException(503, "Chưa cấu hình xác thực tài khoản.")
    return key


def rate_limit(request: Request):
    signature_key()
    if get_settings().app_env == "test" or (request.client and request.client.host == "testclient"):
        return
    now = monotonic()
    for address in list(attempts):
        if attempts[address][-1] <= now - 60:
            del attempts[address]
    recent = attempts.setdefault(request.client.host if request.client else "local", deque())
    while recent and recent[0] <= now - 60:
        recent.popleft()
    if len(recent) >= 10:
        raise HTTPException(429, "Vui lòng thử lại sau một phút.")
    recent.append(now)


async def check_challenge(token: str):
    secret = get_settings().turnstile_secret_key
    if not secret and get_settings().app_env in ("development", "test"):
        return
    if not secret:
        raise HTTPException(503, "Chưa cấu hình xác minh chống spam.")
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            result = await client.post("https://challenges.cloudflare.com/turnstile/v0/siteverify",
                                       data={"secret": secret, "response": token})
            result.raise_for_status()
            ok = result.json().get("success")
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, "Dịch vụ xác minh tạm thời gián đoạn.")
    if ok is not True:
        raise HTTPException(400, "Vui lòng xác minh chống spam.")


def profile(user: User):
    return {
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "referral_code": getattr(user, "referral_code", None),
    }


async def issue(session, user, response):
    now = datetime.now(timezone.utc)
    access = jwt.encode({"sub": str(user.id), "iss": "storefront", "iat": now,
                         "exp": now + timedelta(minutes=15)}, signature_key(), algorithm="HS256")
    token = secrets.token_urlsafe(48)
    session.add(RefreshSession(token_hash=hashlib.sha256(token.encode()).hexdigest(),
                               user_id=user.id, expires_at=now + timedelta(days=30)))
    await session.commit()
    response.set_cookie("refresh", token, httponly=True, secure=get_settings().app_env != "development",
                        samesite="lax", path=cookie_path, max_age=30 * 86400)
    response.headers["Cache-Control"] = "no-store"
    return {"access_token": access, "user": profile(user)}


async def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                       session: AsyncSession = Depends(get_session)):
    try:
        claims = jwt.decode(credentials.credentials if credentials else "", signature_key(),
                            algorithms=["HS256"], issuer="storefront", options={"require": ["exp", "sub"]})
        user = await session.get(User, UUID(claims["sub"]))
    except (jwt.InvalidTokenError, ValueError):
        user = None
    if not user or not user.is_active:
        raise HTTPException(401, "Vui lòng đăng nhập.")
    return user


async def optional_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                                session: AsyncSession = Depends(get_session)) -> User | None:
    if not credentials:
        return None
    try:
        claims = jwt.decode(credentials.credentials, signature_key(),
                            algorithms=["HS256"], issuer="storefront", options={"require": ["exp", "sub"]})
        user = await session.get(User, UUID(claims["sub"]))
        if user and user.is_active:
            return user
    except Exception:
        pass
    return None


async def admin_user(user: User = Depends(current_user)):
    if user.role != "admin":
        raise HTTPException(403, "Yêu cầu quyền quản trị.")
    return user


async def create_user(session, **values):
    ref_code = values.pop("referred_by_code", None)
    referred_by_id = None
    if ref_code:
        referrer = await session.scalar(select(User).where(User.referral_code == ref_code.strip().upper()))
        if referrer:
            referred_by_id = referrer.id

    my_ref_code = secrets.token_hex(4).upper()
    user = User(**values, referral_code=my_ref_code, referred_by_id=referred_by_id, role="customer", is_active=True)
    session.add(user)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "Địa chỉ email đã được sử dụng.")
    session.add(Wallet(user_id=user.id, balance_vnd=0))
    return user


@router.post("/register", status_code=201)
async def register(body: Registration, request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    rate_limit(request)
    await check_challenge(body.challenge)
    hashed = await run_in_threadpool(hasher.hash, body.password)
    user = await create_user(
        session,
        email=body.email.lower(),
        password_hash=hashed,
        full_name=body.full_name.strip(),
        referred_by_code=body.referral_code,
    )
    return await issue(session, user, response)


@router.post("/login")
async def login(body: Credentials, request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    rate_limit(request)
    await check_challenge(body.challenge)
    user = await session.scalar(select(User).where(User.email == body.email.lower()))
    try:
        await run_in_threadpool(hasher.verify, user.password_hash if user and user.password_hash else dummy_hash, body.password)
    except VerificationError:
        raise HTTPException(401, "Email hoặc mật khẩu chưa đúng.")
    if not user or not user.password_hash or not user.is_active:
        raise HTTPException(401, "Email hoặc mật khẩu chưa đúng.")
    return await issue(session, user, response)


@router.post("/google")
async def google(body: GoogleCredential, request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    rate_limit(request)
    client_id = get_settings().google_client_id
    if not client_id:
        raise HTTPException(503, "Chưa cấu hình đăng nhập Google.")
    try:
        claims = await run_in_threadpool(verify_oauth2_token, body.credential, GoogleRequest(), client_id)
    except ValueError:
        raise HTTPException(401, "Thông tin xác thực Google đã hết hạn hoặc không hợp lệ.")
    if claims.get("email_verified") is not True or not claims.get("email"):
        raise HTTPException(401, "Google chưa xác minh email này.")
    user = await session.scalar(select(User).where(User.google_id == claims["sub"]))
    if user is None:
        user = await create_user(session, email=claims["email"].lower(), google_id=claims["sub"],
                                 full_name=(claims.get("name") or claims["email"])[:150])
    if not user.is_active:
        raise HTTPException(403, "Tài khoản đã bị khóa.")
    return await issue(session, user, response)


def cookie_hash(request):
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") != str(get_settings().frontend_url).rstrip("/"):
        raise HTTPException(403, "Nguồn yêu cầu không hợp lệ.")
    return hashlib.sha256(request.cookies.get("refresh", "").encode()).hexdigest()


@router.post("/refresh")
async def refresh(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    stmt = delete(RefreshSession).where(RefreshSession.token_hash == cookie_hash(request),
                                        RefreshSession.expires_at > datetime.now(timezone.utc))
    uid = await session.scalar(stmt.returning(RefreshSession.user_id))
    user = await session.get(User, uid) if uid else None
    if not user or not user.is_active:
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn.")
    return await issue(session, user, response)


@router.post("/logout")
async def logout(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    await session.execute(delete(RefreshSession).where(RefreshSession.token_hash == cookie_hash(request)))
    await session.commit()
    response.delete_cookie("refresh", path=cookie_path)
    return {"ok": True}
