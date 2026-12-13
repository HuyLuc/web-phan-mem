from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user, optional_current_user
from .admin_common import audit, date_filter
from .db import get_session
from .enums import ReportSource, ReportStatus
from .models import ClientErrorReport, User
from .telegram_service import telegram_service
from .telemetry_limits import admit_telemetry

telemetry_router = APIRouter(tags=["telemetry"])
DbSession = Annotated[AsyncSession, Depends(get_session)]


class ClientErrorPayload(BaseModel):
    source: Literal["web_frontend", "tauri_app", "backend_api"] = "tauri_app"
    app_version: str | None = Field(default=None, max_length=30)
    os_info: str | None = Field(default=None, max_length=100)
    license_key: str | None = Field(default=None, max_length=64)
    error_summary: str = Field(min_length=3, max_length=2000)
    log_payload: str | None = Field(default="", max_length=16000)


class UpdateStatusPayload(BaseModel):
    status: Literal["open", "investigating", "resolved"]


def mask_license_key(key: str | None) -> str | None:
    if not key or len(key) <= 4:
        return key
    return "*" * (len(key) - 4) + key[-4:]


@telemetry_router.post("/api/v1/telemetry/client-error", status_code=status.HTTP_201_CREATED)
async def report_client_error(
    body: ClientErrorPayload,
    request: Request,
    tasks: BackgroundTasks,
    session: DbSession,
    user: User | None = Depends(optional_current_user),
):
    """
    Nhận báo cáo sự cố 1-click từ Desktop App Tauri hoặc Web Frontend.
    Tự động cấp mã ERR-XXXXXX và thông báo về Telegram cho đội ngũ phát triển.
    """
    await admit_telemetry(session, request, user)
    trace_id = "ERR-" + uuid4().hex[:8].upper()
    masked_key = mask_license_key(body.license_key)

    report = ClientErrorReport(
        trace_id=trace_id,
        source=body.source,
        user_id=user.id if user else None,
        license_key=masked_key,
        app_version=body.app_version,
        os_info=body.os_info,
        error_summary=body.error_summary,
        log_payload=body.log_payload or "",
        status=ReportStatus.OPEN.value,
    )
    session.add(report)
    await session.commit()
    await session.refresh(report)

    # Gửi cảnh báo Telegram bất đồng bộ trong background
    tasks.add_task(
        telegram_service.alert_client_error,
        trace_id=trace_id,
        source=body.source,
        error_summary=body.error_summary,
        os_info=body.os_info,
        app_version=body.app_version,
    )

    return {
        "status": "recorded",
        "trace_id": trace_id,
        "message": "Báo cáo sự cố đã được tiếp nhận. Đội ngũ kỹ thuật sẽ hỗ trợ bạn sớm nhất.",
    }


# =========================================================================
# ADMIN: QUẢN TRỊ DANH SÁCH BÁO CÁO LỖI CLIENT
# =========================================================================


@telemetry_router.get("/api/v1/admin/telemetry/reports")
async def list_error_reports(
    session: DbSession,
    _: User = Depends(admin_user),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    q: str | None = Query(default=None, max_length=254),
    from_date: datetime | None = None,
    to_date: datetime | None = None,
):
    """Admin xem danh sách báo cáo lỗi gửi lên từ Desktop App."""
    stmt = date_filter(select(ClientErrorReport), ClientErrorReport.created_at, from_date, to_date)
    stmt = stmt.order_by(ClientErrorReport.created_at.desc()).limit(limit).offset(offset)
    if q:
        from sqlalchemy import or_
        stmt = stmt.where(or_(ClientErrorReport.trace_id == q, ClientErrorReport.error_summary.contains(q, autoescape=True)))
    if status_filter:
        stmt = stmt.where(ClientErrorReport.status == status_filter)

    res = await session.execute(stmt)
    reports = res.scalars().all()
    return [
        {
            "id": str(r.id),
            "trace_id": r.trace_id,
            "source": r.source,
            "user_id": str(r.user_id) if r.user_id else None,
            "license_key": r.license_key,
            "app_version": r.app_version,
            "os_info": r.os_info,
            "error_summary": r.error_summary,
            "status": r.status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in reports
    ]


@telemetry_router.patch("/api/v1/admin/telemetry/reports/{report_id}")
async def update_report_status(
    report_id: UUID,
    body: UpdateStatusPayload,
    session: DbSession,
    user: User = Depends(admin_user),
):
    """Admin cập nhật tiến độ xử lý lỗi (investigating, resolved)."""
    report = await session.get(ClientErrorReport, report_id)
    if not report:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy báo cáo lỗi.")

    report.status = body.status
    audit(session, user, "telemetry.status", report.id, body.status)
    await session.commit()
    return {"status": "success", "report_id": str(report.id), "new_status": report.status}


@telemetry_router.get("/api/v1/admin/telemetry/reports/{report_id}")
async def get_report(report_id: UUID, session: DbSession, _: User = Depends(admin_user)):
    report = await session.get(ClientErrorReport, report_id)
    if not report:
        raise HTTPException(404, "Không tìm thấy báo cáo lỗi.")
    return report
