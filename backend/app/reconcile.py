"""Recover missed payOS notifications without trusting browser return parameters."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, func

from . import db, payos_gateway
from .config import get_settings
from .payment_lock import lock_bank_reference
from .models import DepositOrder, PayOSPayment
from .wallet import apply_bank_transfer

BATCH = 20


def verified_reference(row, link):
    if (not row.payment_link_id or not row.account_number or link.id != row.payment_link_id
            or link.order_code != row.order_code or link.amount != row.expected_amount_vnd):
        raise ValueError("Unverified payment mapping")
    if not link.transactions and link.amount_paid == 0 and link.status in {
        "PENDING", "EXPIRED", "CANCELLED", "PROCESSING", "FAILED"
    }:
        return None
    if (link.status != "PAID" or link.amount_paid != row.expected_amount_vnd
            or link.amount_remaining != 0 or len(link.transactions) != 1):
        raise ValueError("Manual reconciliation required")
    tx = link.transactions[0]
    if (not tx.reference.strip() or len(tx.reference) > 140 or tx.amount != link.amount_paid
            or row.account_number not in {tx.account_number, tx.virtual_account_number}):
        raise ValueError("Unverified transaction")
    return "payos:" + tx.reference


async def reconcile(*, apply=False, now=None):
    if get_settings().payment_provider != "payos":
        raise ValueError("payOS is not enabled")
    now = now or datetime.now(timezone.utc)
    query = (select(DepositOrder.id, DepositOrder.expected_amount_vnd, DepositOrder.deposit_code,
                    PayOSPayment.order_code, PayOSPayment.payment_link_id, PayOSPayment.account_number)
             .join(PayOSPayment, PayOSPayment.deposit_id == DepositOrder.id)
             .where(DepositOrder.status.in_(("PENDING", "EXPIRED")),
                    DepositOrder.created_at.between(now - timedelta(days=2), now - timedelta(minutes=2))))
    async with db.SessionLocal() as session:
        count = await session.scalar(select(func.count()).select_from(query.subquery()))
        pages = max(1, (count + BATCH - 1) // BATCH)
        offset = (int(now.timestamp()) // 300 % pages) * BATCH
        rows = (await session.execute(query.order_by(DepositOrder.created_at.desc(), DepositOrder.id)
                                      .offset(offset).limit(BATCH))).all()
    result = dict(checked=0, unpaid=0, eligible=0, credited=0, duplicate=0, review=0, failed=0)
    for row in rows:
        result["checked"] += 1
        try:
            if not row.payment_link_id or not row.account_number:
                raise ValueError("Incomplete mapping")
            link = await payos_gateway.retrieve_link(row.order_code)
            ref = verified_reference(row, link)
            if ref is None:
                result["unpaid"] += 1
                continue
            result["eligible"] += 1
            if not apply:
                continue
            async with db.SessionLocal() as session:
                await lock_bank_reference(session, ref)
                order = await session.get(DepositOrder, row.id, with_for_update=True)
                if (order is None or order.status not in ("PENDING", "EXPIRED")
                        or order.deposit_code != row.deposit_code or order.expected_amount_vnd != link.amount_paid):
                    result["review"] += 1
                    continue
                event = {"amount": link.amount_paid, "description": row.deposit_code,
                         "transferType": "in", "source": "payos_reconciliation"}
                # The webhook uses this same transaction lock, unique reference and ledger writer.
                outcome = await apply_bank_transfer(session, event, ref)
                key = {"success": "credited", "duplicate": "duplicate"}.get(outcome["status"], "review")
                result[key] += 1
        except ValueError:
            result["review"] += 1
        except Exception:
            result["failed"] += 1
    return result
