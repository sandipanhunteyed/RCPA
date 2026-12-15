import json

from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Medical RCPA Field Survey"
    database_url: str = "postgresql+asyncpg://rcpa:rcpa@localhost:5432/rcpa"
    secret_key: str = "dev-secret"
    access_token_minutes: int = 60
    refresh_token_days: int = 14
    backend_cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    notification_email_enabled: bool = False
    notification_push_enabled: bool = False
    notification_outbox_batch_size: int = 25
    notification_outbox_max_attempts: int = 5
    reminder_scheduler_batch_size: int = 25
    feature_workforce_hierarchy: bool = False

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if isinstance(value, str):
            v = value.strip()
            if v.startswith("postgres://"):
                return "postgresql+asyncpg://" + v[len("postgres://"):]
            if v.startswith("postgresql://"):
                return "postgresql+asyncpg://" + v[len("postgresql://"):]
        return value

    @field_validator("backend_cors_origins", mode="before")
    @classmethod
    def split_origins(cls, value: str | list[AnyHttpUrl]) -> list[str]:
        if isinstance(value, str):
            raw = value.strip()
            if raw.startswith('['):
                try:
                    parsed = json.loads(raw)
                except json.JSONDecodeError:
                    parsed = None
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip().strip('"').strip("'") for item in raw.split(',') if item.strip()]
        return [str(item) for item in value]


settings = Settings()
