from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user, optional_current_user
from .db import get_session
from .enums import FileType, LicenseStatus
from .models import License, Product, Release, ReleaseAsset, User
from .storage import presign, validate_object_key
from .admin_common import audit, utc
from packaging.version import InvalidVersion, Version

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
    sha256_hash: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-fA-F]{64}$")
    r2_object_key: str = Field(min_length=3, max_length=500)
    tauri_signature: str | None = Field(default=None, max_length=2000)


class TauriUpdateResponse(BaseModel):
    version: str
    notes: str
    pub_date: str
    url: str
    signature: str


class PublishReleaseRequest(BaseModel):
    is_published: bool


class TimestampView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at", "published_at", mode="before", check_fields=False)
    @classmethod
    def timestamp_as_utc(cls, value):
        return utc(value)


class AssetView(TimestampView):
    id: UUID
    release_id: UUID
    platform: str
    file_type: str
    file_size_bytes: int
    sha256_hash: str
    r2_object_key: str
    tauri_signature: str | None
    created_at: datetime


class ReleaseView(TimestampView):
    id: UUID
    product_id: UUID
    version: str
    changelog_md: str
    is_published: bool
    published_at: datetime | None
    created_at: datetime


class AdminReleaseView(ReleaseView):
    assets: list[AssetView]


async def commit_release_change(session):
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "Phiên bản hoặc asset đã tồn tại hay có dữ liệu liên kết không hợp lệ.") from None


@releases_router.patch("/api/v1/admin/releases/{release_id}", response_model=ReleaseView)
async def publish_release(release_id: UUID, body: PublishReleaseRequest, session: DbSession, user: User = Depends(admin_user)):
    release = await session.get(Release, release_id, with_for_update=True)
    if not release:
        raise HTTPException(404, "Không tìm thấy bản phát hành.")
    release.is_published = body.is_published
    release.published_at = datetime.now(timezone.utc) if body.is_published else None
    audit(session, user, "release.publish", release.id, str(body.is_published))
    if body.is_published:
        from .notifications import notify_release
        await notify_release(session,release,await session.get(Product,release.product_id))
    await session.commit()
    return release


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


@releases_router.get("/api/v1/admin/products/{product_id}/releases", response_model=list[AdminReleaseView])
async def list_product_releases(
    product_id: UUID,
    session: DbSession,
    _: User = Depends(admin_user),
):
    """Admin lấy danh sách toàn bộ phiên bản và file đính kèm của sản phẩm."""
    rel_stmt = (
        select(Release)
        .where(Release.product_id == product_id)
        .order_by(Release.created_at.desc(), Release.id.desc())
    )
    res = await session.execute(rel_stmt)
    releases = res.scalars().all()

    output = []
    for r in releases:
        asset_stmt = (
            select(ReleaseAsset)
            .where(ReleaseAsset.release_id == r.id)
            .order_by(ReleaseAsset.created_at.desc(), ReleaseAsset.id.desc())
        )
        a_res = await session.execute(asset_stmt)
        assets = a_res.scalars().all()
        output.append(AdminReleaseView(**ReleaseView.model_validate(r).model_dump(),
            assets=[AssetView.model_validate(a) for a in assets]))
    return output


@releases_router.post("/api/v1/admin/products/{product_id}/releases", response_model=ReleaseView, status_code=status.HTTP_201_CREATED)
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
    if body.is_published:
        from .notifications import notify_release
        await session.flush()
        await notify_release(session,rel,prod)
    await commit_release_change(session)
    await session.refresh(rel)
    return rel


@releases_router.post("/api/v1/admin/releases/{release_id}/assets", response_model=AssetView, status_code=status.HTTP_201_CREATED)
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

    validate_object_key(body.r2_object_key)
    if body.file_type == "updater_bundle" and not (body.tauri_signature or "").strip():
        raise HTTPException(422, "Gói cập nhật phải có chữ ký Tauri.")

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
    await commit_release_change(session)
    await session.refresh(asset)
    return asset


@releases_router.post("/api/v1/admin/releases/{release_id}/assets/upload-url")
async def generate_presigned_upload_url(
    release_id: UUID,
    session: DbSession,
    filename: str = Query(min_length=1, max_length=180, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$"),
    platform: str = Query(min_length=2, max_length=64, pattern=r"^[a-z0-9]+(?:-[a-z0-9_]+)+$"),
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
    upload_url = presign(key, upload=True)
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
    user: User | None = Depends(optional_current_user),
):
    """
    Cung cấp link tải bộ cài đặt an toàn cho người dùng:
    - Nếu app miễn phí: Cho phép tải ngay.
    - Nếu app trả phí: Kiểm tra khách hàng đã có ít nhất 1 License Key ACTIVE cho sản phẩm này.
    """
    prod = await session.scalar(select(Product).where(Product.slug == product_slug, Product.status == "published"))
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
                or_(License.expires_at.is_(None), License.expires_at > datetime.now(timezone.utc)),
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
        .order_by(Release.published_at.desc().nulls_last(), Release.created_at.desc(), Release.id.desc(),
                  ReleaseAsset.created_at.desc(), ReleaseAsset.id.desc())
    )
    result = (await session.execute(stmt)).first()
    if not result:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Chưa có bộ cài đặt cho hệ điều hành '{platform}'.")

    asset, rel = result
    # Sinh Presigned GET URL ngắn hạn (10 phút)
    download_url = presign(asset.r2_object_key)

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
    prod = await session.scalar(select(Product).where(Product.slug == product_slug, Product.status == "published"))
    if not prod:
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    try:
        current_semver = Version(current_version)
    except InvalidVersion:
        raise HTTPException(422, "Phiên bản hiện tại không hợp lệ.")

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
        .order_by(Release.published_at.desc().nulls_last(), Release.created_at.desc(), Release.id.desc(),
                  ReleaseAsset.created_at.desc(), ReleaseAsset.id.desc())
    )
    rows = (await session.execute(stmt)).all()

    candidates = []
    for rel, asset in rows:
        try:
            version = Version(rel.version)
        except InvalidVersion:
            continue
        if not version.is_prerelease and version > current_semver and (asset.tauri_signature or "").strip():
            candidates.append((version, rel, asset))
    for _, rel, asset in sorted(candidates, key=lambda item: item[0], reverse=True):
        return TauriUpdateResponse(
            version=rel.version, notes=rel.changelog_md,
            pub_date=utc(rel.published_at or rel.created_at).strftime("%Y-%m-%dT%H:%M:%SZ"),
            url=presign(asset.r2_object_key), signature=asset.tauri_signature,
        )

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@releases_router.get("/api/v1/releases/{product_slug}/{target}/{arch}/{current_version}", response_model=TauriUpdateResponse)
async def tauri_auto_update_with_arch(product_slug: str, target: str, arch: str, current_version: str, session: DbSession):
    return await tauri_auto_update_check(product_slug, f"{target}-{arch}", current_version, session)
