from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AnyHttpUrl, Field, model_validator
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
    telegram_bot_token: str | None = Field(default=None, repr=False)
    telegram_chat_id: str | None = None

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
