import asyncio
from uuid import UUID


def add_installer(product_id, *, published=True, kind="installer", size=123, version="0.1.0", platform="windows-x86_64"):
    from app import db
    from app.models import Release, ReleaseAsset

    async def seed():
        async with db.SessionLocal() as session:
            release = Release(product_id=UUID(str(product_id)), version=version, changelog_md="", is_published=published)
            session.add(release)
            await session.flush()
            session.add(ReleaseAsset(release_id=release.id, platform=platform, file_type=kind,
                                     file_size_bytes=size, sha256_hash="a" * 64,
                                     r2_object_key=f"releases/{product_id}/{version}/setup.bin"))
            await session.commit()
            return release.id

    return asyncio.run(seed())
