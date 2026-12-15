from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import AnyHttpUrl, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(Path(__file__).resolve().parents[2] / ".env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    database_url: str = Field(min_length=1, repr=False)
    app_env: Literal["development", "test", "staging", "production"] = "development"
    frontend_url: AnyHttpUrl = AnyHttpUrl("http://localhost:5173")
    log_dir: Path = Path("logs")
    jwt_secret_key: str | None = Field(default=None, repr=False)
    turnstile_secret_key: str | None = Field(default=None, repr=False)
    google_client_id: str | None = None
    bank_webhook_secret: str | None = Field(default=None, repr=False)
    payment_provider: Literal["bank", "payos"] = "bank"
    payos_client_id: str | None = Field(default=None, repr=False)
    payos_api_key: str | None = Field(default=None, repr=False)
    payos_checksum_key: str | None = Field(default=None, repr=False)
    ed25519_private_key_hex: str | None = Field(default=None, repr=False)
    telegram_bot_token: str | None = Field(default=None, repr=False)
    telegram_chat_id: str | None = None
    email_provider: Literal["disabled", "memory", "resend", "brevo", "smtp"] = "disabled"
    email_from: str | None = None
    email_from_name: str = "NOVIX"
    email_logo_url: str | None = None
    resend_api_key: str | None = Field(default=None, repr=False)
    brevo_api_key: str | None = Field(default=None, repr=False)
    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str | None = None
    smtp_password: str | None = Field(default=None, repr=False)
    smtp_security: Literal["starttls", "ssl"] = "starttls"
    r2_endpoint_url: AnyHttpUrl | None = None
    r2_account_id: str | None = None
    r2_access_key_id: str | None = Field(default=None, repr=False)
    r2_secret_access_key: str | None = Field(default=None, repr=False)
    r2_bucket_name: str | None = None
    r2_region: str = Field(default="auto", min_length=1)

    @field_validator("r2_endpoint_url", mode="before")
    @classmethod
    def empty_storage_endpoint(cls, value):
        return None if value == "" else value

    @model_validator(mode="after")
    def check_auth_secrets(self):
        if self.jwt_secret_key and len(self.jwt_secret_key) < 32:
            raise ValueError("JWT_SECRET_KEY requires at least 32 characters.")
        if self.app_env == "production" and not (self.jwt_secret_key and self.turnstile_secret_key):
            raise ValueError("Production requires JWT_SECRET_KEY and TURNSTILE_SECRET_KEY.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


def frontend_origins() -> list[str]:
    """Exact origins; loopback aliases only for the configured development port."""
    settings = get_settings()
    parsed = urlsplit(str(settings.frontend_url))
    origin = f'{parsed.scheme}://{parsed.netloc}'
    origins = [origin]
    if settings.app_env == 'development' and parsed.hostname in ('localhost', '127.0.0.1', '::1'):
        port = f':{parsed.port}' if parsed.port else ''
        for host in ('localhost', '127.0.0.1', '[::1]'):
            alias = f'{parsed.scheme}://{host}{port}'
            if alias not in origins:
                origins.append(alias)
    return origins
