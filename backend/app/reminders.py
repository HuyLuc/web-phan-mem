"""Durable reminder delivery with short claims and retry after failure/crash."""
from datetime import datetime, timedelta, timezone
from math import ceil
from uuid import uuid4

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from .email_service import email_service
from .models import License, LicenseReminder, Product, User
from .settings_service import settings_service


def utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


async def send_expiring_reminders(session, *, now=None):
    now = now or datetime.now(timezone.utc)
    settings = await settings_service.read(session)
    days = settings.get("renewal_remind_days", [5, 1])
    if not days:
        return {"ok": True, "reminded_count": 0, "failed_count": 0}
    rows = (await session.execute(
        select(License, User.email, Product.name).join(User, User.id == License.user_id)
        .join(Product, Product.id == License.product_id).where(
            License.status == "active", License.expires_at > now,
            or_(License.expires_at <= now + timedelta(days=max(days)), License.id.in_(
                select(LicenseReminder.license_id).where(LicenseReminder.status != "sent")
            )), User.is_active.is_(True),
        )
    )).all()
    sent = failed = 0
    jobs = {}
    for license_item, email, product_name in rows:
        expiry = utc(license_item.expires_at)
        days_left = ceil((expiry - now).total_seconds() / 86400)
        pending = (await session.scalars(select(LicenseReminder).where(
            LicenseReminder.license_id == license_item.id, LicenseReminder.expires_at == expiry,
            LicenseReminder.status != "sent", LicenseReminder.days_before.in_(days),
        ))).all()
        milestones = {r.days_before for r in pending}
        if days_left in days:
            milestones.add(days_left)
        for milestone in milestones:
            jobs[(license_item.id, expiry, milestone)] = (license_item, email, product_name)
    for (license_id, expiry, days_left), (license_item, email, product_name) in jobs.items():
        license_item = await session.get(License, license_id, with_for_update=True, populate_existing=True)
        if license_item.status != "active" or license_item.expires_at is None or utc(license_item.expires_at) != expiry:
            continue
        identity = (license_id, expiry, days_left)
        stmt = select(LicenseReminder).where(
            LicenseReminder.license_id == identity[0], LicenseReminder.expires_at == identity[1],
            LicenseReminder.days_before == identity[2],
        ).with_for_update().execution_options(populate_existing=True)
        record = await session.scalar(stmt)
        if record is None:
            try:
                async with session.begin_nested():
                    record = LicenseReminder(license_id=identity[0], expires_at=expiry,
                        days_before=days_left, status="failed", attempts=0)
                    session.add(record)
                    await session.flush()
            except IntegrityError:
                record = await session.scalar(stmt)
        claim_time = datetime.now(timezone.utc)
        if record is None or record.status == "sent" or (
            record.status == "sending" and record.lease_until and utc(record.lease_until) > claim_time
        ):
            continue
        record.status = "sending"
        record.attempts += 1
        record.claim_token = claim = uuid4()
        record.lease_until = claim_time + timedelta(minutes=5)
        reminder_id = record.id
        license_key = license_item.license_key
        from .notifications import notify_expiry
        await notify_expiry(session,license_item,product_name,days_left)
        await session.commit()
        try:
            delivered = await email_service.send_renewal_reminder(
                to_email=email, product_name=product_name, license_key=license_key,
                days_left=days_left, expires_at=expiry, idempotency_key=f"license-reminder-{reminder_id}",
            )
        except Exception:
            delivered = False
        record = await session.get(LicenseReminder, reminder_id, with_for_update=True, populate_existing=True)
        if record.claim_token != claim:
            continue
        record.status = "sent" if delivered else "failed"
        record.sent_at = datetime.now(timezone.utc) if delivered else None
        record.last_error = None if delivered else "delivery_not_confirmed"
        record.lease_until = None
        await session.commit()
        sent += int(bool(delivered))
        failed += int(not delivered)
    return {"ok": failed == 0, "reminded_count": sent, "failed_count": failed}
