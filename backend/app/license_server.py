from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import current_user
from .db import get_session
from .enums import LicenseStatus
from .license_crypto import get_public_key_hex, sign_license_payload
from .models import License, LicenseActivation, Product, ProductPlan, User
from .settings_service import settings_service

license_server_router = APIRouter(prefix="/api/v1/licenses", tags=["license-server"])
DbSession = Annotated[AsyncSession, Depends(get_session)]


class ActivateRequest(BaseModel):
    license_key: str = Field(min_length=10, max_length=64)
    hwid: str = Field(min_length=8, max_length=128)
    device_name: str = Field(default="Desktop PC", max_length=150)
    app_version: str = Field(default="1.0.0", max_length=30)


class ValidateRequest(BaseModel):
    license_key: str = Field(min_length=10, max_length=64)
    hwid: str = Field(min_length=8, max_length=128)
    app_version: str | None = Field(default=None, max_length=30)


class DeactivateRequest(BaseModel):
    license_key: str = Field(min_length=10, max_length=64)
    hwid: str = Field(min_length=8, max_length=128)


class DeviceActivationView(BaseModel):
    id: UUID
    device_name: str
    hwid_masked: str
    app_version: str
    is_active: bool
    activated_at: datetime
    last_seen_at: datetime
    revoked_at: datetime | None


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@license_server_router.get("/public-key")
async def get_license_public_key():
    """Cung cấp Public Key Ed25519 cho Client Desktop (Tauri) xác thực Offline."""
    return {
        "algorithm": "Ed25519",
        "public_key_hex": get_public_key_hex(),
    }


@license_server_router.post("/activate")
async def activate_license(
    body: ActivateRequest,
    session: DbSession,
):
    """
    Kích hoạt License Key cho thiết bị Desktop (Tauri App).
    Kiểm tra hạn mức thiết bị (max_devices) và sinh Signed License Token (Ed25519).
    """
    now = datetime.now(timezone.utc)

    # 1. Tìm và kiểm tra License
    license_obj = await session.scalar(
        select(License).where(License.license_key == body.license_key.strip()).with_for_update()
    )
    if not license_obj:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mã License Key không tồn tại trên hệ thống.")

    if license_obj.status != LicenseStatus.ACTIVE.value:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Giấy phép đang ở trạng thái '{license_obj.status}', không thể kích hoạt.")

    curr_expire = ensure_utc(license_obj.expires_at)
    if curr_expire and curr_expire < now:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Giấy phép bản quyền này đã hết hạn sử dụng. Vui lòng gia hạn.")

    product = await session.get(Product, license_obj.product_id)
    plan = await session.get(ProductPlan, license_obj.plan_id)

    # 2. Kiểm tra thiết bị
    existing_activation = await session.scalar(
        select(LicenseActivation).where(
            LicenseActivation.license_id == license_obj.id,
            LicenseActivation.hwid == body.hwid.strip(),
            LicenseActivation.revoked_at.is_(None),
        )
    )

    if existing_activation:
        # Máy này đã active trước đó -> Cập nhật thông tin
        existing_activation.last_seen_at = now
        existing_activation.device_name = body.device_name
        existing_activation.app_version = body.app_version
    else:
        # Thiết bị mới -> Kiểm tra số lượng thiết bị đang active
        active_count = await session.scalar(
            select(func.count(LicenseActivation.id)).where(
                LicenseActivation.license_id == license_obj.id,
                LicenseActivation.revoked_at.is_(None),
            )
        ) or 0

        if active_count >= license_obj.max_devices:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": "Đã đạt giới hạn số thiết bị tối đa cho giấy phép này.",
                    "error_code": "MAX_DEVICES_REACHED",
                    "max_devices": license_obj.max_devices,
                    "active_devices": active_count,
                },
            )

        new_activation = LicenseActivation(
            license_id=license_obj.id,
            hwid=body.hwid.strip(),
            device_name=body.device_name,
            app_version=body.app_version,
            activated_at=now,
            last_seen_at=now,
        )
        session.add(new_activation)

    # 3. Ký chứng chỉ Ed25519 (Signed License Token)
    settings = await settings_service.read(session)
    grace_days = settings.get("offline_grace_days", 7)
    offline_grace = now + timedelta(days=grace_days)
    payload = {
        "license_key": license_obj.license_key,
        "product_slug": product.slug if product else "",
        "plan_code": plan.code if plan else "",
        "hwid": body.hwid.strip(),
        "device_name": body.device_name,
        "issued_at": int(now.timestamp()),
        "expires_at": int(curr_expire.timestamp()) if curr_expire else None,
        "offline_grace_until": int(offline_grace.timestamp()),
    }
    signed_token = sign_license_payload(payload)
    await session.commit()

    return {
        "status": "active",
        "signed_token": signed_token,
        "payload": payload,
        "offline_grace_days": grace_days,
    }


@license_server_router.post("/validate")
async def validate_heartbeat(
    body: ValidateRequest,
    session: DbSession,
):
    """
    Heartbeat định kỳ từ Client Desktop.
    Kiểm tra trạng thái bản quyền và gia hạn thời gian chạy Offline (offline_grace_until).
    """
    now = datetime.now(timezone.utc)

    license_obj = await session.scalar(
        select(License).where(License.license_key == body.license_key.strip())
    )
    if not license_obj or license_obj.status != LicenseStatus.ACTIVE.value:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Giấy phép không hợp lệ hoặc đã bị thu hồi.")

    curr_expire = ensure_utc(license_obj.expires_at)
    if curr_expire and curr_expire < now:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Giấy phép bản quyền này đã hết hạn sử dụng.")

    # Kiểm tra xem máy này có bị gỡ từ Customer Portal trên Web hay không
    activation = await session.scalar(
        select(LicenseActivation).where(
            LicenseActivation.license_id == license_obj.id,
            LicenseActivation.hwid == body.hwid.strip(),
        ).order_by(LicenseActivation.activated_at.desc())
    )

    if not activation or activation.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "message": "Thiết bị này đã bị hủy kích hoạt từ cổng quản trị trên Web.",
                "error_code": "DEVICE_REVOKED",
            },
        )

    # Cập nhật thời gian online gần nhất
    activation.last_seen_at = now
    if body.app_version:
        activation.app_version = body.app_version
    product = await session.get(Product, license_obj.product_id)
    plan = await session.get(ProductPlan, license_obj.plan_id)

    # Ký chứng chỉ mới được gia hạn offline_grace_until
    settings = await settings_service.read(session)
    offline_grace = now + timedelta(days=settings.get("offline_grace_days", 7))
    payload = {
        "license_key": license_obj.license_key,
        "product_slug": product.slug if product else "",
        "plan_code": plan.code if plan else "",
        "hwid": body.hwid.strip(),
        "device_name": activation.device_name,
        "issued_at": int(now.timestamp()),
        "expires_at": int(curr_expire.timestamp()) if curr_expire else None,
        "offline_grace_until": int(offline_grace.timestamp()),
    }
    signed_token = sign_license_payload(payload)
    await session.commit()

    return {
        "status": "active",
        "signed_token": signed_token,
        "payload": payload,
    }


@license_server_router.post("/deactivate")
async def deactivate_from_client(
    body: DeactivateRequest,
    session: DbSession,
):
    """
    Gỡ kích hoạt trực tiếp từ Desktop App ('Gỡ kích hoạt máy này').
    Giải phóng slot máy trên Server.
    """
    now = datetime.now(timezone.utc)
    license_obj = await session.scalar(
        select(License).where(License.license_key == body.license_key.strip())
    )
    if not license_obj:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy License Key.")

    activation = await session.scalar(
        select(LicenseActivation).where(
            LicenseActivation.license_id == license_obj.id,
            LicenseActivation.hwid == body.hwid.strip(),
            LicenseActivation.revoked_at.is_(None),
        )
    )
    if activation:
        activation.revoked_at = now
        await session.commit()

    return {"ok": True, "message": "Đã giải phóng thiết bị thành công."}


# =========================================================================
# CUSTOMER PORTAL: QUẢN LÝ & GỠ THIẾT BỊ TỪ TRÌNH DUYỆT WEB
# =========================================================================


@license_server_router.get("/{license_id}/devices", response_model=list[DeviceActivationView])
async def list_license_devices(
    license_id: UUID,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    """Khách hàng xem danh sách các máy đã kích hoạt cho License của mình."""
    lic = await session.scalar(
        select(License).where(License.id == license_id, License.user_id == user.id)
    )
    if not lic:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy bản quyền.")

    activations = (await session.scalars(
        select(LicenseActivation)
        .where(LicenseActivation.license_id == lic.id)
        .order_by(LicenseActivation.activated_at.desc())
    )).all()

    items = []
    for a in activations:
        # Che bớt HWID để bảo mật
        masked = f"{a.hwid[:6]}...{a.hwid[-6:]}" if len(a.hwid) > 12 else a.hwid
        items.append(
            DeviceActivationView(
                id=a.id,
                device_name=a.device_name,
                hwid_masked=masked,
                app_version=a.app_version,
                is_active=a.revoked_at is None,
                activated_at=a.activated_at,
                last_seen_at=a.last_seen_at,
                revoked_at=a.revoked_at,
            )
        )
    return items


@license_server_router.delete("/{license_id}/devices/{device_id}")
async def revoke_device_from_web(
    license_id: UUID,
    device_id: UUID,
    user: Annotated[User, Depends(current_user)],
    session: DbSession,
):
    """Khách hàng bấm 'Gỡ thiết bị' trên Web để giải phóng slot máy cũ."""
    now = datetime.now(timezone.utc)
    lic = await session.scalar(
        select(License).where(License.id == license_id, License.user_id == user.id)
    )
    if not lic:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy bản quyền.")

    activation = await session.scalar(
        select(LicenseActivation).where(
            LicenseActivation.id == device_id,
            LicenseActivation.license_id == lic.id,
            LicenseActivation.revoked_at.is_(None),
        )
    )
    if not activation:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Thiết bị không tồn tại hoặc đã bị gỡ trước đó.")

    activation.revoked_at = now
    await session.commit()

    return {"ok": True, "message": "Đã gỡ thiết bị thành công. Slot kích hoạt đã được giải phóng."}
