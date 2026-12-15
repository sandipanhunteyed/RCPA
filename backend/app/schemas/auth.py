import uuid
from datetime import date

from pydantic import BaseModel, EmailStr

from app.schemas.common import ORMModel


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class MeResponse(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    name: str
    email: str
    role: str
    permissions: list[str] = []
    enabled_modules: list[str] = []
    subscription_plan: str = "standard"
    subscription_status: str = "active"
    subscription_expiry_date: date | None = None
    user_limit: int = 50
    storage_limit_mb: int = 1024


class RefreshSessionRead(ORMModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_name: str
    user_email: str
    role_name: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    created_at: str
    expires_at: str
    revoked_at: str | None = None
    is_active: bool

