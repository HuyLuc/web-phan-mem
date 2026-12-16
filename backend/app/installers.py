"""One selection rule for checkout, catalog, admin and download links."""
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .enums import FileType
from .models import Release, ReleaseAsset


class InstallerView(BaseModel):
    platform: str
    version: str
    file_size_bytes: int


def published_installers(product_id: UUID):
    return (
        select(ReleaseAsset, Release)
        .join(Release, ReleaseAsset.release_id == Release.id)
        .where(
            Release.product_id == product_id,
            Release.is_published.is_(True),
            ReleaseAsset.file_type == FileType.INSTALLER.value,
            ReleaseAsset.file_size_bytes > 0,
            ReleaseAsset.platform.regexp_match("^[a-zA-Z0-9][a-zA-Z0-9_-]+$"),
        )
        .order_by(Release.published_at.desc().nulls_last(), Release.created_at.desc(), Release.id.desc(),
                  ReleaseAsset.created_at.desc(), ReleaseAsset.id.desc())
    )


async def latest_installers(session: AsyncSession, product_id: UUID) -> list[InstallerView]:
    query = published_installers(product_id).with_only_columns(
        ReleaseAsset.platform, Release.version, ReleaseAsset.file_size_bytes
    )
    latest = {}
    for platform, version, size in await session.execute(query):
        if platform not in latest:
            latest[platform] = InstallerView(platform=platform, version=version, file_size_bytes=size)
    return list(latest.values())
