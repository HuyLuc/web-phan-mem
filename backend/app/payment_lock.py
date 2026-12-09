"""Serialize bank-reference processing before reads, including unmatched events."""
from hashlib import blake2b
from sqlalchemy import func, select


async def lock_bank_reference(session, external_tx_ref: str):
    if session.get_bind().dialect.name == "postgresql":
        # Stable across Python processes. Hash collisions only serialize unrelated events.
        key = int.from_bytes(blake2b(("bank:" + external_tx_ref).encode(), digest_size=8).digest(), signed=True)
        await session.execute(select(func.pg_advisory_xact_lock(key)))
