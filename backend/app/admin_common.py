from datetime import datetime, timezone
from fastapi import HTTPException
from .models import AuditLog
from pydantic import BaseModel, ConfigDict, field_validator


class UtcView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_validator('created_at', 'updated_at', 'read_at', mode='before', check_fields=False)
    @classmethod
    def timestamp_as_utc(cls, value):
        return utc(value)


def utc(value):
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def date_filter(stmt, column, from_date=None, to_date=None):
    start, end = utc(from_date), utc(to_date)
    if start and end and start >= end:
        raise HTTPException(422, "from_date phải nhỏ hơn to_date.")
    if start:
        stmt = stmt.where(column >= start)
    if end:
        stmt = stmt.where(column < end)
    return stmt


def audit(session, user, action, target_id, note):
    session.add(AuditLog(actor_id=user.id, action=action, target_id=target_id, note=note))


def csv_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value
