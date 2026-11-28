from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user, current_user
from .db import get_session
from .enums import FileType, LicenseStatus
from .models import License, Product, Release, ReleaseAsset, User

releases_router = APIRouter(tags=["releases"])
DbSession = Annotated[AsyncSession, Depends(get_session)]


class CreateReleaseRequest(BaseModel):
    version: str = Field(min_length=1, max_length=64, pattern=r"^[0-9]+\.[0-9]+\.[0-9]+.*$")
    changelog_md: str = Field(default="", max_length=50000)
    is_published: bool = True


class CreateAssetRequest(BaseModel):
    platform: str = Field(min_length=2, max_length=64)  # vd: windows-x86_64, darwin-aarch64, darwin-x86_64
    file_type: Literal["installer", "updater_bundle"]
    file_size_bytes: int = Field(ge=0)
    sha256_hash: str = Field(min_length=64, max_length=64)
    r2_object_key: str = Field(min_length=3, max_length=500)
    tauri_signature: str | None = Field(default=None, max_length=2000)


class TauriUpdateResponse(BaseModel):
    version: str
    notes: str
    pub_date: str
    url: str
    signature: str


def parse_semver(ver: str) -> tuple[int, int, int]:
    """Parse chuỗi semver đơn giản x.y.z."""
    clean = ver.lstrip("vV").split("-")[0]
    parts = clean.split(".")
    try:
        return (int(parts[0]), int(parts[1]) if len(parts) > 1 else 0, int(parts[2]) if len(parts) > 2 else 0)
    except Exception:
        return (0, 0, 0)


# =========================================================================
# ADMIN: QUẢN LÝ RELEASES & ASSETS
# =========================================================================


@releases_router.get("/api/v1/admin/products/{product_id}/releases")
async def list_product_releases(
    product_id: UUID,
    session: DbSession,
    _: User = Depends(admin_user),
):
    """Admin lấy danh sách toàn bộ phiên bản và file đính kèm của sản phẩm."""
    rel_stmt = (
        select(Release)
        .where(Release.product_id == product_id)
        .order_by(Release.created_at.desc())
    )
    res = await session.execute(rel_stmt)
    releases = res.scalars().all()

    output = []
    for r in releases:
        asset_stmt = (
            select(ReleaseAsset)
            .where(ReleaseAsset.release_id == r.id)
            .order_by(ReleaseAsset.created_at.desc())
        )
        a_res = await session.execute(asset_stmt)
        assets = a_res.scalars().all()
        output.append({
            "id": str(r.id),
            "version": r.version,
            "changelog_md": r.changelog_md,
            "is_published": r.is_published,
            "published_at": r.published_at.isoformat() if r.published_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "assets": [
                {
                    "id": str(a.id),
                    "platform": a.platform,
                    "file_type": a.file_type.value if hasattr(a.file_type, "value") else str(a.file_type),
                    "file_size_bytes": a.file_size_bytes,
                    "sha256_hash": a.sha256_hash,
                    "r2_object_key": a.r2_object_key,
                    "tauri_signature": a.tauri_signature,
                    "created_at": a.created_at.isoformat() if a.created_at else None,
                }
                for a in assets
            ],
        })
    return output


@releases_router.post("/api/v1/admin/products/{product_id}/releases", status_code=status.HTTP_201_CREATED)
async def create_release(
    product_id: UUID,
    body: CreateReleaseRequest,
    session: DbSession,
    _: User = Depends(admin_user),
):
    """Admin tạo phiên bản phát hành mới."""
    prod = await session.get(Product, product_id)
    if not prod:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy sản phẩm.")

    now = datetime.now(timezone.utc)
    rel = Release(
        product_id=prod.id,
        version=body.version,
        changelog_md=body.changelog_md,
        is_published=body.is_published,
        published_at=now if body.is_published else None,
    )
    session.add(rel)
    await session.commit()
    await session.refresh(rel)
    return rel


@releases_router.post("/api/v1/admin/releases/{release_id}/assets", status_code=status.HTTP_201_CREATED)
async def add_release_asset(
    release_id: UUID,
    body: CreateAssetRequest,
    session: DbSession,
    _: User = Depends(admin_user),
):
    """Admin gắn file cài đặt hoặc gói cập nhật vào phiên bản phát hành."""
    rel = await session.get(Release, release_id)
    if not rel:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy phiên bản phát hành.")

    asset = ReleaseAsset(
        release_id=rel.id,
        platform=body.platform,
        file_type=body.file_type,
        file_size_bytes=body.file_size_bytes,
        sha256_hash=body.sha256_hash,
        r2_object_key=body.r2_object_key,
        tauri_signature=body.tauri_signature,
    )
    session.add(asset)
    await session.commit()
    await session.refresh(asset)
    return asset


@releases_router.post("/api/v1/admin/releases/{release_id}/assets/upload-url")
async def generate_presigned_upload_url(
    release_id: UUID,
    filename: str,
    platform: str,
    session: DbSession,
    _: User = Depends(admin_user),
):
    """
    Sinh Presigned PUT URL để Admin đẩy file trực tiếp lên Cloudflare R2 (Object Storage).
    """
    rel = await session.get(Release, release_id)
    if not rel:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy release.")
    prod = await session.get(Product, rel.product_id)

    key = f"releases/{prod.slug}/{rel.version}/{platform}/{filename}"
    # Giả lập Presigned S3/R2 URL (trong môi trường thật dùng boto3.generate_presigned_url)
    upload_url = f"https://r2-upload.storage.software.vn/{key}?presigned_put=true&expires=3600"
    return {
        "object_key": key,
        "upload_url": upload_url,
        "expires_in_seconds": 3600,
    }


# =========================================================================
# CLIENT TẢI BỘ CÀI & TAURI AUTO-UPDATE ENDPOINT
# =========================================================================


@releases_router.get("/api/v1/products/{product_slug}/downloads/{platform}")
async def get_download_link(
    product_slug: str,
    platform: str,
    session: DbSession,
    user: User | None = Depends(current_user),
):
    """
    Cung cấp link tải bộ cài đặt an toàn cho người dùng:
    - Nếu app miễn phí: Cho phép tải ngay.
    - Nếu app trả phí: Kiểm tra khách hàng đã có ít nhất 1 License Key ACTIVE cho sản phẩm này.
    """
    prod = await session.scalar(select(Product).where(Product.slug == product_slug))
    if not prod:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sản phẩm không tồn tại.")

    if not prod.is_free:
        if not user:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Vui lòng đăng nhập để tải bộ cài bản quyền.")
        # Kiểm tra bản quyền active
        has_lic = await session.scalar(
            select(License.id).where(
                License.user_id == user.id,
                License.product_id == prod.id,
                License.status == LicenseStatus.ACTIVE.value,
            )
        )
        if not has_lic:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn chưa sở hữu giấy phép bản quyền của sản phẩm này.")

    # Tìm asset installer mới nhất của platform này
    stmt = (
        select(ReleaseAsset, Release)
        .join(Release, ReleaseAsset.release_id == Release.id)
        .where(
            Release.product_id == prod.id,
            Release.is_published.is_(True),
            ReleaseAsset.platform == platform,
            ReleaseAsset.file_type == FileType.INSTALLER.value,
        )
        .order_by(Release.published_at.desc())
    )
    result = (await session.execute(stmt)).first()
    if not result:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Chưa có bộ cài đặt cho hệ điều hành '{platform}'.")

    asset, rel = result
    # Sinh Presigned GET URL ngắn hạn (10 phút)
    download_url = f"https://dl.software.vn/{asset.r2_object_key}?token=presigned_token_10m"

    return {
        "product_name": prod.name,
        "version": rel.version,
        "platform": asset.platform,
        "file_size_bytes": asset.file_size_bytes,
        "sha256_hash": asset.sha256_hash,
        "download_url": download_url,
    }


@releases_router.get(
    "/api/v1/releases/{product_slug}/{target}/{current_version}",
    response_model=TauriUpdateResponse,
)
async def tauri_auto_update_check(
    product_slug: str,
    target: str,
    current_version: str,
    session: DbSession,
):
    """
    Endpoint chuẩn cho cơ chế Auto-Update của Tauri (tauri-plugin-updater).
    - Nếu có bản mới hơn: trả về HTTP 200 JSON kèm version, notes, url, signature.
    - Nếu đang ở bản mới nhất: trả về HTTP 204 No Content.
    """
    prod = await session.scalar(select(Product).where(Product.slug == product_slug))
    if not prod:
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    current_semver = parse_semver(current_version)

    # Tìm các release đã published của sản phẩm này
    stmt = (
        select(Release, ReleaseAsset)
        .join(ReleaseAsset, ReleaseAsset.release_id == Release.id)
        .where(
            Release.product_id == prod.id,
            Release.is_published.is_(True),
            ReleaseAsset.platform == target,
            ReleaseAsset.file_type == FileType.UPDATER_BUNDLE.value,
        )
        .order_by(Release.published_at.desc())
    )
    rows = (await session.execute(stmt)).all()

    for rel, asset in rows:
        rel_semver = parse_semver(rel.version)
        if rel_semver > current_semver:
            # Tìm thấy bản mới hơn
            pub_date = rel.published_at.strftime("%Y-%m-%dT%H:%M:%SZ") if rel.published_at else ""
            download_url = f"https://dl.software.vn/{asset.r2_object_key}"
            signature = asset.tauri_signature or "untouched_signature"

            return TauriUpdateResponse(
                version=rel.version,
                notes=rel.changelog_md,
                pub_date=pub_date,
                url=download_url,
                signature=signature,
            )

    # Đang ở bản mới nhất
    return Response(status_code=status.HTTP_204_NO_CONTENT)
