from contextlib import asynccontextmanager
import asyncio
from time import perf_counter
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from loguru import logger
from sqlalchemy import text
from starlette.exceptions import HTTPException

from .admin import router as admin
from .admin_ops import router as admin_ops
from .affiliate import admin_affiliate_router, affiliate_router
from .auth import router as auth
from .shopping import router as shopping_router
from .console import router as console_router
from .community import router as community
from .catalog import DbSession, router as catalog
from .config import frontend_origins, get_settings
from .coupons import coupons_router
from .db import engine
from .license_server import license_server_router
from .observability import configure_logging
from .orders import licenses_router, orders_router
from .releases import releases_router
from .settings_service import PUBLIC_KEYS, settings_service
from .telegram_service import telegram_service
from .telemetry import telemetry_router
from .wallet import wallet_router, webhook_router
from .support import router as support_router, admin_router as admin_support_router
from .notifications import router as notifications_router
from .reviews import router as reviews_router
from .telemetry_limits import TelemetryBodyLimitMiddleware

config = get_settings()
configure_logging(config.log_dir)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        yield
    finally:
        await engine.dispose()


development = config.app_env != "production"
app = FastAPI(
    title="NOVIX", lifespan=lifespan,
    docs_url="/docs" if development else None,
    redoc_url=None, openapi_url="/openapi.json" if development else None,
)
app.include_router(console_router)
app.include_router(shopping_router)
app.include_router(catalog, prefix="/api/v1")
app.include_router(auth)
app.include_router(community)
app.include_router(admin)
app.include_router(admin_ops)
app.include_router(wallet_router)
app.include_router(webhook_router)
app.include_router(orders_router)
app.include_router(licenses_router)
app.include_router(license_server_router)
app.include_router(releases_router)
app.include_router(telemetry_router)
app.include_router(coupons_router)
app.include_router(affiliate_router)
app.include_router(admin_affiliate_router)
app.include_router(support_router)
app.include_router(admin_support_router)
app.include_router(notifications_router)
app.include_router(reviews_router)
app.add_middleware(TelemetryBodyLimitMiddleware)


def error_response(request: Request, status: int, detail: Any, headers=None) -> JSONResponse:
    return JSONResponse(
        {"detail": detail, "trace_id": request.state.trace_id}, status_code=status, headers=headers,
    )


@app.exception_handler(HTTPException)
async def handle_http(request: Request, exc: HTTPException):
    return error_response(request, exc.status_code, exc.detail, exc.headers)


@app.exception_handler(RequestValidationError)
async def handle_validation(request: Request, exc: RequestValidationError):
    return error_response(request, 422, "Tham số yêu cầu không hợp lệ.")


@app.middleware("http")
async def trace_request(request: Request, call_next):
    request.state.trace_id = uuid4().hex
    start = perf_counter()
    with logger.contextualize(trace_id=request.state.trace_id):
        try:
            response = await call_next(request)
        except Exception as exc:
            logger.exception("request_failed")
            endpoint = getattr(request.scope.get("route"), "path", request.url.path)
            asyncio.create_task(
                telegram_service.alert_server_error(
                    trace_id=request.state.trace_id,
                    method=request.method,
                    path=endpoint,
                    error_msg=type(exc).__name__,
                    client_ip=request.client.host if request.client else "Unknown",
                )
            )
            response = error_response(request, 500, "Không thể xử lý yêu cầu.")
        endpoint = getattr(request.scope.get("route"), "path", "<unknown>")
        logger.bind(
            method=request.method, endpoint=endpoint, status=response.status_code,
            duration_ms=round((perf_counter() - start) * 1000, 2),
        ).info("request_completed")
    if request.url.path.startswith(("/api/v1/admin/", "/api/v1/shop/")):
        response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Trace-ID"] = request.state.trace_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.add_middleware(
    CORSMiddleware, allow_origins=frontend_origins(),
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"], allow_credentials=True,
    expose_headers=["X-Trace-ID"],
)


@app.get("/api/v1/health")
async def health(session: DbSession):
    await session.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.get("/api/v1/public/config")
async def public_config(session: DbSession):
    values = await settings_service.read(session)
    return {key: values[key] for key in PUBLIC_KEYS}
