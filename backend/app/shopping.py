"""Opt-in offers and account-scoped checkout, including verified payOS settlement."""
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit, utc
from .auth import admin_user, current_user
from .config import get_settings
from .db import get_session
from .installers import published_installers
from .models import (DepositOrder, Favorite, License, PayOSPayment, Product, ProductPlan,
                     Purchase, ShopOffer, TrialClaim, User)
from .notifications import notify
from .orders import CheckoutRequest, deliver, generate_license_key, price_coupon, stage_checkout

router = APIRouter(prefix="/api/v1", tags=["shopping"])
DB = Annotated[AsyncSession, Depends(get_session)]
Admin = Annotated[User, Depends(admin_user)]
Member = Annotated[User, Depends(current_user)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class OfferInput(Input):
    kind: Literal["trial", "sale", "combo"]
    title: str = Field(min_length=2, max_length=100)
    plan_id: UUID
    second_id: UUID | None = None
    percent: int = Field(0, ge=0, le=99)
    days: int = Field(0, ge=0, le=90)
    starts_at: AwareDatetime
    ends_at: AwareDatetime

    @model_validator(mode="after")
    def validate_offer(self):
        if self.starts_at >= self.ends_at or (self.kind == "combo") != bool(self.second_id):
            raise ValueError("Invalid offer window or second plan")
        if self.kind == "trial":
            if not self.days or self.percent:
                raise ValueError("Invalid trial")
        elif self.days or not self.percent:
            raise ValueError("Invalid discount")
        return self


class Enable(Input):
    enabled: bool


class Buy(Input):
    key: UUID
    method: Literal["wallet", "qr"]
    plan_id: UUID
    offer_id: UUID | None = None
    coupon_code: str | None = Field(None, max_length=64)
    total: int = Field(ge=0, le=10**9)


def available(offer, now):
    return offer and offer.enabled and utc(offer.starts_at) <= now < utc(offer.ends_at)


@router.get("/shop/favorites")
async def favorites(user: Member, session: DB):
    rows = await session.execute(select(Product.id, Product.slug, Product.name).join(Favorite)
        .where(Favorite.user_id == user.id, Product.status == "published").order_by(Favorite.created_at.desc()))
    return [dict(row._mapping) for row in rows]


@router.put("/shop/favorites/{product_id}")
async def save_favorite(product_id: UUID, user: Member, session: DB):
    product = await session.get(Product, product_id)
    if not product or product.status != "published":
        raise HTTPException(404, "Sản phẩm không còn công khai.")
    insert = pg_insert if session.get_bind().dialect.name == "postgresql" else sqlite_insert
    await session.execute(insert(Favorite).values(user_id=user.id, product_id=product_id).on_conflict_do_nothing())
    await session.commit()
    return {"saved": True}


@router.delete("/shop/favorites/{product_id}")
async def forget(product_id: UUID, user: Member, session: DB):
    await session.execute(delete(Favorite).where(Favorite.user_id == user.id, Favorite.product_id == product_id))
    await session.commit()
    return {"saved": False}


def plan_query():
    return select(ProductPlan, Product).join(Product, Product.id == ProductPlan.product_id).where(
        Product.status == "published", Product.is_free.is_(False), ProductPlan.is_active.is_(True),
        published_installers(Product.id).order_by(None).correlate(Product).exists())


def line(plan, product, percent=0):
    price = plan.price_vnd
    return dict(id=str(plan.id), product=str(product.id), name=product.name, plan=plan.name,
                days=plan.duration_days, devices=plan.max_devices, price=price, due=price - price * percent // 100)


def offer_view(offer, plans):
    ids = [offer.plan_id] + ([offer.second_id] if offer.second_id else [])
    items = [line(*plans[key], offer.percent) for key in ids if key in plans and plans[key][0].price_vnd > 0]
    return dict(id=offer.id, title=offer.title, kind=offer.kind, percent=offer.percent, days=offer.days,
                starts_at=utc(offer.starts_at), ends_at=utc(offer.ends_at), enabled=offer.enabled,
                items=items if len(items) == len(ids) else [])


@router.get("/admin/offers")
async def admin_offers(user: Admin, session: DB):
    plans = {p.id: (p, product) for p, product in await session.execute(
        plan_query().where(ProductPlan.price_vnd > 0).order_by(Product.name, ProductPlan.name))}
    offers = await session.scalars(select(ShopOffer).order_by(ShopOffer.created_at.desc()))
    return dict(plans=[line(*pair) for pair in plans.values()], offers=[offer_view(o, plans) for o in offers])


@router.post("/admin/offers", status_code=201)
async def create_offer(body: OfferInput, user: Admin, session: DB):
    keys = [body.plan_id] + ([body.second_id] if body.second_id else [])
    products = {p.product_id for p, _ in await session.execute(
        plan_query().where(ProductPlan.id.in_(keys), ProductPlan.price_vnd > 0))}
    if len(products) != len(keys):
        raise HTTPException(409, "Chọn các phần mềm khác nhau có gói trả phí và bộ cài công khai.")
    if body.ends_at <= datetime.now(timezone.utc):
        raise HTTPException(409, "Thời điểm kết thúc đã qua.")
    offer = ShopOffer(**body.model_dump(exclude={"starts_at", "ends_at"}), id=uuid4(),
                      starts_at=utc(body.starts_at), ends_at=utc(body.ends_at), enabled=False)
    session.add(offer)
    audit(session, user, "offer.create", offer.id, "Tạo bản nháp")
    await session.commit()
    return {"id": offer.id}


@router.patch("/admin/offers/{key}")
async def toggle_offer(key: UUID, body: Enable, user: Admin, session: DB):
    offer = await session.get(ShopOffer, key, with_for_update=True)
    if not offer:
        raise HTTPException(404, "Không tìm thấy ưu đãi.")
    if body.enabled and utc(offer.ends_at) <= datetime.now(timezone.utc):
        raise HTTPException(409, "Ưu đãi đã hết hạn.")
    offer.enabled = body.enabled
    audit(session, user, "offer.enable" if body.enabled else "offer.disable", key, "Cập nhật ưu đãi")
    await session.commit()
    return {"enabled": body.enabled}


@router.get("/shop/offers/{product_id}")
async def offers(product_id: UUID, session: DB):
    now = datetime.now(timezone.utc)
    ids = select(ProductPlan.id).where(ProductPlan.product_id == product_id)
    rows = list(await session.scalars(select(ShopOffer).where(
        ShopOffer.enabled.is_(True), ShopOffer.starts_at <= now, ShopOffer.ends_at > now,
        or_(ShopOffer.plan_id.in_(ids), ShopOffer.second_id.in_(ids))).order_by(ShopOffer.ends_at)))
    keys = {key for o in rows for key in (o.plan_id, o.second_id) if key}
    plans = {p.id: (p, item) for p, item in await session.execute(plan_query().where(ProductPlan.id.in_(keys)))}
    return dict(qr=get_settings().payment_provider == "payos",
                offers=[view for o in rows if (view := offer_view(o, plans))["items"]])


@router.post("/shop/trials/{key}")
async def claim_trial(key: UUID, user: Member, session: DB):
    await session.get(User, user.id, with_for_update=True)
    offer = await session.get(ShopOffer, key, with_for_update={"read": True})
    now = datetime.now(timezone.utc)
    if not available(offer, now) or offer.kind != "trial":
        raise HTTPException(409, "Chương trình dùng thử không còn hiệu lực.")
    plan = await session.scalar(plan_query().where(ProductPlan.id == offer.plan_id,
                                                   ProductPlan.price_vnd > 0).with_for_update(read=True))
    if not plan:
        raise HTTPException(409, "Phần mềm chưa sẵn sàng.")
    claim = await session.get(TrialClaim, (user.id, plan.product_id))
    if claim:
        raise HTTPException(409, "Bạn đã dùng thử phần mềm này. Hãy kiểm tra thư viện.")
    existing = await session.scalar(select(License.id).where(License.user_id == user.id,
        License.product_id == plan.product_id, License.status == "active",
        or_(License.expires_at.is_(None), License.expires_at > now)))
    if existing:
        raise HTTPException(409, "Bạn đang có bản quyền cho phần mềm này.")
    lic = License(user_id=user.id, product_id=plan.product_id, plan_id=plan.id, max_devices=1,
                  license_key=generate_license_key(), expires_at=now + timedelta(days=offer.days))
    session.add(lic)
    await session.flush()
    session.add(TrialClaim(user_id=user.id, product_id=plan.product_id, license_id=lic.id))
    await notify(session, user.id, f"trial:{lic.id}", "Đã cấp bản dùng thử", offer.title, "/tai-khoan?tab=licenses")
    await session.commit()
    return {"expires_at": lic.expires_at}


async def quote(session, body, now):
    keys = [body.plan_id]
    percent = 0
    if body.offer_id:
        offer = await session.get(ShopOffer, body.offer_id, with_for_update={"read": True})
        if (not available(offer, now) or offer.kind == "trial" or body.coupon_code
                or body.plan_id != offer.plan_id):
            raise HTTPException(409, "Ưu đãi không hợp lệ hoặc đã kết thúc. Vui lòng chọn lại.")
        percent = offer.percent
        if offer.second_id:
            keys.append(offer.second_id)
    rows = await session.execute(plan_query().where(ProductPlan.id.in_(keys)).order_by(ProductPlan.id)
                                 .with_for_update(read=True))
    plans = {p.id: (p, product) for p, product in rows}
    if len(plans) != len(keys) or (percent and any(not p.price_vnd for p, _ in plans.values())):
        raise HTTPException(409, "Gói hoặc bộ cài không còn khả dụng.")
    lines = [line(*plans[key], percent) for key in keys]
    if body.coupon_code:
        coupon, discount = await price_coupon(session, body.coupon_code, plans[body.plan_id][0].product_id,
                                               lines[0]["price"], now)
        lines[0].update(due=max(0, lines[0]["price"] - discount), coupon=str(coupon.id))
    if sum(item["due"] for item in lines) != body.total:
        raise HTTPException(409, "Giá đã thay đổi. Tải lại trang để xem giá mới.")
    return lines


async def fulfill(session, purchase, user, body):
    mails, orders = [], []
    for item in purchase.quote:
        req = CheckoutRequest(plan_id=UUID(item["id"]), coupon_code=body.coupon_code)
        discount = item["price"] - item["due"] if body.offer_id else 0
        view, mail = await stage_checkout(req, user, session, discount)
        if view.amount_vnd != item["due"]:
            raise HTTPException(409, "Số tiền đã thay đổi.")
        mails.append(mail)
        orders.append(view.order_code)
    purchase.status = "completed"
    purchase.orders = orders
    return mails


async def settle(session, purchase, deposit, reference):
    """Called under the deposit and wallet locks. Keep verified funds on an invalid quote."""
    now = datetime.now(timezone.utc)
    body = Buy.model_validate(purchase.request)
    user = await session.get(User, purchase.user_id)
    if (user.is_active and reference.startswith("payos:") and deposit.actual_amount_vnd == body.total
            and deposit.user_id == purchase.user_id and now < utc(deposit.expires_at)):
        try:
            async with session.begin_nested():
                if await quote(session, body, now) != purchase.quote:
                    raise HTTPException(409, "Gói đã thay đổi.")
                return await fulfill(session, purchase, user, body)
        except HTTPException:
            pass
    purchase.status = "credited"
    await notify(session, user.id, f"credit:{purchase.id}", "Tiền đã về ví",
                 "Chưa thể cấp bản quyền theo báo giá. Kiểm tra số dư trước khi mua lại.", "/tai-khoan")
    return []


async def receipt(session, purchase):
    result = dict(id=purchase.id, status=purchase.status, orders=purchase.orders, total=purchase.request["total"],
                  items=[f"{item['name']} · {item['plan']}" for item in purchase.quote])
    if purchase.status == "pending":
        from .payos_gateway import display
        payment = await session.get(PayOSPayment, purchase.deposit_id)
        deposit = await session.get(DepositOrder, purchase.deposit_id)
        result.update(expires_at=utc(deposit.expires_at))
        if utc(deposit.expires_at) <= datetime.now(timezone.utc):
            result["status"] = "expired"
        elif payment and payment.qr_code:
            info = display(payment)
            result.update(qr_url=info["qr_url"], payment_url=info["payment_url"])
        else:
            result["status"] = "preparing"
    return result


@router.get("/shop/purchases/{key}")
async def purchase_status(key: UUID, user: Member, session: DB):
    purchase = await session.get(Purchase, key)
    if not purchase or purchase.user_id != user.id:
        raise HTTPException(404, "Không tìm thấy giao dịch.")
    return await receipt(session, purchase)


@router.post("/shop/purchases")
async def buy(body: Buy, user: Member, session: DB):
    await session.get(User, user.id, with_for_update=True)
    previous = await session.get(Purchase, body.key)
    request = body.model_dump(mode="json")
    if previous:
        if previous.user_id != user.id or previous.request != request:
            raise HTTPException(409, "Mã giao dịch đã được sử dụng.")
        return await receipt(session, previous)
    now = datetime.now(timezone.utc)
    lines = await quote(session, body, now)
    purchase = Purchase(id=body.key, user_id=user.id, request=request, quote=lines, status="pending", orders=[])
    if body.method == "qr":
        from .wallet import DepositRequest, prepare_deposit
        if get_settings().payment_provider != "payos" or body.total <= 0:
            raise HTTPException(409, "Thanh toán QR chưa khả dụng.")
        recent = await session.scalar(select(func.count(Purchase.id)).where(
            Purchase.user_id == user.id, Purchase.status == "pending",
            Purchase.created_at > now - timedelta(minutes=15)))
        if recent >= 5:
            raise HTTPException(429, "Bạn đã tạo nhiều mã QR. Vui lòng kiểm tra các giao dịch trước.")
        await prepare_deposit(DepositRequest(amount_vnd=body.total), user, session, purchase)
    else:
        session.add(purchase)
        mails = await fulfill(session, purchase, user, body)
        await session.commit()
        for mail in mails:
            await deliver(mail)
    return await receipt(session, purchase)
