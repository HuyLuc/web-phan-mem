from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import admin_user
from .db import get_session
from .models import Product, ProductPlan, User
from .settings_service import settings_service

router = APIRouter(prefix="/api/v1/admin", dependencies=[Depends(admin_user)], tags=["admin"])


class ProductFields(BaseModel):
    slug: str = Field(max_length=100, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str = Field(min_length=1, max_length=200)
    short_description: str = Field(max_length=2000)
    content_md: str = Field(max_length=100000)
    is_free: bool
    status: Literal["draft", "published", "archived"]


class PlanFields(BaseModel):
    code: str = Field(min_length=1, max_length=50, pattern=r"^[a-z0-9_-]+$")
    name: str = Field(min_length=1, max_length=100)
    price_vnd: int = Field(ge=0, le=10**12)
    duration_days: int | None = Field(default=None, gt=0, le=36500)
    max_devices: int = Field(ge=1, le=10000)
    is_active: bool


async def persist(session, record, fields):
    for key, value in fields.model_dump().items():
        setattr(record, key, value)
    session.add(record)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "Mã đã được sử dụng hoặc dữ liệu liên kết không hợp lệ.")
    return {"id": record.id, **fields.model_dump()}


async def existing(session, model, record_id):
    record = await session.get(model, record_id)
    if record is None:
        raise HTTPException(404, "Không tìm thấy bản ghi.")
    return record


@router.get("/products")
async def products(session: AsyncSession = Depends(get_session)):
    return (await session.scalars(select(Product).order_by(Product.name))).all()


@router.post("/products", status_code=201)
async def create_product(body: ProductFields, session: AsyncSession = Depends(get_session)):
    return await persist(session, Product(), body)


@router.put("/products/{product_id}")
async def update_product(product_id: UUID, body: ProductFields, session: AsyncSession = Depends(get_session)):
    return await persist(session, await existing(session, Product, product_id), body)


@router.get("/products/{product_id}/plans")
async def plans(product_id: UUID, session: AsyncSession = Depends(get_session)):
    query = select(ProductPlan).where(ProductPlan.product_id == product_id).order_by(ProductPlan.price_vnd)
    return (await session.scalars(query)).all()


@router.post("/products/{product_id}/plans", status_code=201)
async def create_plan(product_id: UUID, body: PlanFields, session: AsyncSession = Depends(get_session)):
    await existing(session, Product, product_id)
    return await persist(session, ProductPlan(product_id=product_id), body)


@router.put("/plans/{plan_id}")
async def update_plan(plan_id: UUID, body: PlanFields, session: AsyncSession = Depends(get_session)):
    return await persist(session, await existing(session, ProductPlan, plan_id), body)


class SettingValue(BaseModel):
    value: Any


@router.get("/settings")
async def settings(session: AsyncSession = Depends(get_session)):
    return await settings_service.read(session)


@router.put("/settings/{key}")
async def set_setting(key: str, body: SettingValue, user: User = Depends(admin_user),
                      session: AsyncSession = Depends(get_session)):
    try:
        await settings_service.write(session, key, body.value, updated_by=user.id)
    except ValueError:
        raise HTTPException(422, "Khóa hoặc giá trị cấu hình chưa hợp lệ.")
    return {"ok": True}
