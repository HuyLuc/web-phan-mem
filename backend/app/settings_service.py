import time
from copy import deepcopy
from typing import Annotated, Any
from uuid import UUID

from pydantic import Field, HttpUrl, StringConstraints, TypeAdapter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import SystemSetting

Positive = Annotated[int, Field(strict=True, gt=0, le=2**31 - 1)]
NonNegative = Annotated[int, Field(strict=True, ge=0, le=2**31 - 1)]
Percent = Annotated[int, Field(strict=True, ge=0, le=100)]
Contact = Annotated[str, StringConstraints(max_length=254)]
VALIDATORS = {
    "maintenance_mode": TypeAdapter(Annotated[bool, Field(strict=True)]),
    "min_deposit_vnd": TypeAdapter(Positive),
    "qr_expire_minutes": TypeAdapter(Positive),
    "offline_grace_days": TypeAdapter(Positive),
    "renewal_remind_days": TypeAdapter(list[Positive]),
    "deposit_code_prefix": TypeAdapter(Annotated[str, StringConstraints(pattern=r"^[A-Z]{1,12}$")]),
    "vietqr_bank_id": TypeAdapter(Contact),
    "vietqr_account_no": TypeAdapter(Contact),
    "vietqr_account_name": TypeAdapter(Contact),
    "support_contact_url": TypeAdapter(Contact),
    "support_email": TypeAdapter(Contact),
    "deposit_promo_enabled": TypeAdapter(Annotated[bool, Field(strict=True)]),
    "deposit_promo_percent": TypeAdapter(Percent),
    "deposit_promo_min_vnd": TypeAdapter(NonNegative),
    "deposit_promo_title": TypeAdapter(Contact),
    "affiliate_enabled": TypeAdapter(Annotated[bool, Field(strict=True)]),
    "affiliate_commission_percent": TypeAdapter(Percent),
}
PUBLIC_KEYS = (
    "maintenance_mode",
    "support_contact_url",
    "support_email",
    "min_deposit_vnd",
    "deposit_promo_enabled",
    "deposit_promo_percent",
    "deposit_promo_min_vnd",
    "deposit_promo_title",
    "affiliate_enabled",
    "affiliate_commission_percent",
)


class SettingsService:
    def __init__(self, ttl: int = 60):
        self.ttl = ttl
        self._cache: dict[str, Any] = {}
        self._expires = 0.0
        self._generation = 0

    async def read(self, session: AsyncSession) -> dict[str, Any]:
        if time.monotonic() < self._expires:
            return deepcopy(self._cache)
        generation = self._generation
        rows = await session.execute(select(SystemSetting.key, SystemSetting.value))
        values = dict(rows.all())
        if generation == self._generation:
            self._cache = values
            self._expires = time.monotonic() + self.ttl
        return deepcopy(values)

    async def write(self, session: AsyncSession, key: str, value: Any, updated_by: UUID | None = None) -> None:
        if key not in VALIDATORS:
            raise ValueError("Khóa cấu hình không được hỗ trợ.")
        value = VALIDATORS[key].validate_python(value)
        if key == "support_contact_url" and value:
            TypeAdapter(HttpUrl).validate_python(value)
        if key == "support_email" and value and ("@" not in value or any(c.isspace() for c in value)):
            raise ValueError("Email hỗ trợ không hợp lệ.")
        row = await session.get(SystemSetting, key, with_for_update=True)
        if row is None:
            raise ValueError("Chưa khởi tạo cấu hình. Hãy chạy migration.")
        row.value = value
        row.updated_by = updated_by
        await session.commit()
        self._generation += 1
        self._expires = 0


settings_service = SettingsService()
