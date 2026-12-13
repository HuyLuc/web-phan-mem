from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .admin_common import audit, utc, UtcView
from .auth import current_user, admin_user
from .db import get_session
from .models import Order, Product, ProductReview, User
from .notifications import notify

router = APIRouter(tags=['reviews'])


class ReviewInput(BaseModel):
    rating: int = Field(strict=True,ge=1,le=5)
    body: str = Field(min_length=10,max_length=2000)

    @field_validator('body')
    @classmethod
    def meaningful(cls,value):
        if len(value.strip())<10:
            raise ValueError('Vui lòng viết ít nhất 10 ký tự.')
        return value.strip()


class ModerationInput(BaseModel):
    status: Literal['approved','hidden']
    note: str = Field(min_length=3,max_length=500,pattern=r'.*\S.*')


class OwnReviewView(UtcView):
    id: UUID
    rating: int
    body: str
    status: str
    moderation_note: str | None
    created_at: datetime
    updated_at: datetime


def purchase_exists():
    return exists(select(Order.id).where(Order.user_id==ProductReview.user_id,
        Order.product_id==ProductReview.product_id,Order.status=='COMPLETED')).correlate(ProductReview)


async def purchased(session,user_id,product_id):
    return bool(await session.scalar(select(Order.id).where(Order.user_id==user_id,Order.product_id==product_id,Order.status=='COMPLETED').limit(1)))


async def published_product(session,slug):
    product=await session.scalar(select(Product).where(Product.slug==slug,Product.status=='published'))
    if not product:
        raise HTTPException(404,'Không tìm thấy phần mềm.')
    return product


@router.get('/api/v1/products/{slug}/reviews')
async def public_reviews(slug:str,offset:int=Query(0,ge=0),session:AsyncSession=Depends(get_session)):
    product=await published_product(session,slug)
    filters=(ProductReview.product_id==product.id,ProductReview.status=='approved',purchase_exists(),User.is_active.is_(True))
    total,average=(await session.execute(select(func.count(ProductReview.id),func.avg(ProductReview.rating)).join(User,User.id==ProductReview.user_id).where(*filters))).one()
    rows=(await session.execute(select(ProductReview,User.full_name).join(User,User.id==ProductReview.user_id).where(*filters).order_by(ProductReview.created_at.desc(),ProductReview.id).offset(offset).limit(20))).all()
    items=[]
    for review,name in rows:
        parts=name.split()
        display_name=(parts[0]+' '+parts[-1][0]+'.') if len(parts)>1 else (parts[0][0]+'***' if parts else 'Khách hàng')
        items.append({'id':review.id,'rating':review.rating,'body':review.body,'display_name':display_name,
            'created_at':utc(review.created_at),'updated_at':utc(review.updated_at),'verified_purchase':True})
    return {'items':items,'total':total,'average':round(float(average),2) if average is not None else None}


@router.get('/api/v1/products/{slug}/my-review')
async def my_review(slug:str,user:User=Depends(current_user),session:AsyncSession=Depends(get_session)):
    product=await published_product(session,slug)
    review=await session.scalar(select(ProductReview).where(ProductReview.user_id==user.id,ProductReview.product_id==product.id))
    return {'eligible':await purchased(session,user.id,product.id),'review':OwnReviewView.model_validate(review) if review else None}


@router.put('/api/v1/products/{slug}/my-review')
async def save_review(slug:str,body:ReviewInput,user:User=Depends(current_user),session:AsyncSession=Depends(get_session)):
    product=await published_product(session,slug)
    await session.get(User,user.id,with_for_update=True)
    if not await purchased(session,user.id,product.id):
        raise HTTPException(403,'Chỉ khách có đơn mua hoàn tất, chưa hoàn tiền mới có thể đánh giá.')
    review=await session.scalar(select(ProductReview).where(ProductReview.user_id==user.id,ProductReview.product_id==product.id).with_for_update())
    if not review:
        review=ProductReview(user_id=user.id,product_id=product.id)
        session.add(review)
    review.rating,review.body=body.rating,body.body
    review.status,review.moderated_by,review.moderation_note='pending',None,None
    review.updated_at=datetime.now(timezone.utc)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409,'Đánh giá vừa được cập nhật ở phiên khác. Vui lòng tải lại.') from None
    return OwnReviewView.model_validate(review)


@router.delete('/api/v1/products/{slug}/my-review')
async def delete_review(slug:str,user:User=Depends(current_user),session:AsyncSession=Depends(get_session)):
    product=await published_product(session,slug)
    review=await session.scalar(select(ProductReview).where(ProductReview.user_id==user.id,ProductReview.product_id==product.id))
    if review:
        await session.delete(review)
        await session.commit()
    return {'ok':True}


@router.get('/api/v1/admin/reviews',dependencies=[Depends(admin_user)])
async def admin_reviews(status:Literal['pending','approved','hidden']|None='pending',product_id:UUID|None=None,
                        offset:int=Query(0,ge=0),session:AsyncSession=Depends(get_session)):
    query=select(ProductReview,Product.name,User.full_name,purchase_exists().label('eligible')).join(Product,Product.id==ProductReview.product_id).join(User,User.id==ProductReview.user_id)
    if status:
        query=query.where(ProductReview.status==status)
    if product_id:
        query=query.where(ProductReview.product_id==product_id)
    total=await session.scalar(select(func.count()).select_from(query.subquery()))
    rows=(await session.execute(query.order_by(ProductReview.updated_at.desc(),ProductReview.id).offset(offset).limit(20))).all()
    return {'items':[{'id':item.id,'product_name':product_name,'author_name':author,'rating':item.rating,
        'body':item.body,'status':item.status,'created_at':utc(item.created_at),'eligible':eligible,
        'moderation_note':item.moderation_note} for item,product_name,author,eligible in rows],'total':total}


@router.patch('/api/v1/admin/reviews/{review_id}')
async def moderate(review_id:UUID,body:ModerationInput,user:User=Depends(admin_user),session:AsyncSession=Depends(get_session)):
    review=await session.get(ProductReview,review_id,with_for_update=True)
    if not review:
        raise HTTPException(404,'Không tìm thấy đánh giá.')
    if body.status=='approved' and not await purchased(session,review.user_id,review.product_id):
        raise HTTPException(409,'Đánh giá không còn đơn mua hợp lệ để xác nhận.')
    if review.status==body.status and review.moderation_note==body.note:
        return OwnReviewView.model_validate(review)
    review.status,review.moderated_by,review.moderation_note=body.status,user.id,body.note.strip()
    audit(session,user,'review.moderate',review.id,body.status+': '+body.note)
    await notify(session,review.user_id,f'review:{review.id}:{review.updated_at.isoformat()}:{body.status}',
        'Đánh giá của bạn đã được xem xét','Đánh giá đã được duyệt.' if body.status=='approved' else 'Đánh giá chưa được công khai. Bạn có thể xem phản hồi và chỉnh sửa để gửi lại.',
        '/san-pham/'+(await session.get(Product,review.product_id)).slug+'#danh-gia')
    review.updated_at = datetime.now(timezone.utc)
    await session.commit()
    return OwnReviewView.model_validate(review)
