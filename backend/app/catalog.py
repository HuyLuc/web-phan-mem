from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .db import get_session
from .installers import InstallerView, latest_installers
from .enums import ProductStatus
from .models import Product, ProductPlan, Release, normalize_search
from .admin_common import utc

router = APIRouter(prefix="/products", tags=["catalog"])
DbSession = Annotated[AsyncSession, Depends(get_session)]
Category = Literal['productivity','creative','utilities','development','security']
OperatingSystem = Literal['windows','macos','linux']


class PlanView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    code: str
    name: str
    price_vnd: int
    duration_days: int | None
    max_devices: int


class ProductView(BaseModel):
    id: UUID
    slug: str
    name: str
    short_description: str
    is_free: bool
    created_at: datetime
    plans: list[PlanView]
    category: str | None = None
    operating_systems: list[str] = []


class ReleaseView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    version: str
    changelog_md: str
    published_at: datetime | None

    @field_validator("published_at", mode="before")
    @classmethod
    def publication_as_utc(cls, value):
        return utc(value)


class ProductDetail(ProductView):
    content_md: str
    releases: list[ReleaseView]
    installers: list[InstallerView]


async def with_plans(session: AsyncSession, products: list[Product]) -> list[ProductView]:
    if not products:
        return []
    plans = await session.scalars(
        select(ProductPlan)
        .where(ProductPlan.product_id.in_([p.id for p in products]), ProductPlan.is_active.is_(True))
        .order_by(ProductPlan.price_vnd, ProductPlan.code)
    )
    grouped: dict[UUID, list[PlanView]] = {product.id: [] for product in products}
    for plan in plans:
        grouped[plan.product_id].append(PlanView.model_validate(plan))
    return [
        ProductView(
            id=p.id, slug=p.slug, name=p.name, short_description=p.short_description,
            is_free=p.is_free, created_at=p.created_at, plans=grouped[p.id],
            category=p.category, operating_systems=[system for system in ('windows','macos','linux') if getattr(p,'supports_'+system)],
        )
        for p in products
    ]


@router.get("", response_model=list[ProductView])
async def list_products(
    session: DbSession, is_free: bool | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
    category: Category | None = None,
    operating_system: OperatingSystem | None = None,
    q: Annotated[str, Query(max_length=200)] = '',
) -> list[ProductView]:
    query = select(Product).where(Product.status == ProductStatus.PUBLISHED)
    if is_free is not None:
        query = query.where(Product.is_free == is_free)
    if category:
        query = query.where(Product.category == category)
    if operating_system:
        query = query.where(getattr(Product,'supports_'+operating_system).is_(True))
    if q.strip():
        query = query.where(Product.search_text.contains(normalize_search(q.strip()), autoescape=True))
    products = await session.scalars(
        query.order_by(Product.created_at.desc(), Product.slug).limit(limit).offset(offset)
    )
    return await with_plans(session, list(products))


@router.get("/{slug}", response_model=ProductDetail)
async def product_detail(slug: str, session: DbSession) -> ProductDetail:
    product = await session.scalar(
        select(Product).where(Product.slug == slug, Product.status == ProductStatus.PUBLISHED)
    )
    if product is None:
        raise HTTPException(404, "Không tìm thấy phần mềm.")
    [summary] = await with_plans(session, [product])
    releases = await session.scalars(
        select(Release)
        .where(Release.product_id == product.id, Release.is_published.is_(True))
        .order_by(Release.published_at.desc().nulls_last(), Release.created_at.desc(), Release.id.desc())
    )
    return ProductDetail(
        **summary.model_dump(), content_md=product.content_md,
        installers=await latest_installers(session, product.id),
        releases=[ReleaseView.model_validate(item) for item in releases],
    )


@router.get("/{slug}/download")
async def download_free_product(slug: str, session: DbSession):
    product = await session.scalar(
        select(Product).where(Product.slug == slug, Product.status == ProductStatus.PUBLISHED)
    )
    if product is None:
        raise HTTPException(404, "Không tìm thấy phần mềm.")
    if not product.is_free:
        raise HTTPException(400, "Phần mềm trả phí yêu cầu kích hoạt bản quyền để tải về.")
    release = await session.scalar(
        select(Release)
        .where(Release.product_id == product.id, Release.is_published.is_(True))
        .order_by(Release.published_at.desc().nulls_last(), Release.created_at.desc(), Release.id.desc())
    )
    if release is None:
        raise HTTPException(404, "Chưa có bản phát hành khả dụng cho phần mềm này.")
    return {"slug": product.slug, "version": release.version, "status": "available"}
