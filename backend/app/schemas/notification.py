import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import BaseRead, ORMModel

NotificationSeverity = Literal["info", "success", "warning", "error"]
NotificationChannel = Literal["in_app", "email", "push"]
NotificationOutboxStatus = Literal["pending", "processing", "sent", "failed", "skipped"]
DevicePlatform = Literal["android", "ios", "web"]


class NotificationRead(BaseRead):
    company_id: uuid.UUID
    recipient_user_id: uuid.UUID
    type: str
    title: str
    message: str
    severity: NotificationSeverity
    entity_type: str | None = None
    entity_id: uuid.UUID | None = None
    action_url: str | None = None
    is_read: bool
    read_at: datetime | None = None


class NotificationUnreadCount(BaseModel):
    count: int


class NotificationPreferenceRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    in_app_enabled: bool = True
    email_enabled: bool = False
    push_enabled: bool = False
    survey_submitted: bool = True
    survey_approved: bool = True
    survey_rejected: bool = True
    reminders: bool = True
    user_security: bool = True
    imports: bool = True
    created_at: datetime
    updated_at: datetime


class NotificationPreferenceUpdate(BaseModel):
    in_app_enabled: bool = True
    email_enabled: bool = False
    push_enabled: bool = False
    survey_submitted: bool = True
    survey_approved: bool = True
    survey_rejected: bool = True
    reminders: bool = True
    user_security: bool = True
    imports: bool = True


class DeviceTokenCreate(BaseModel):
    token: str = Field(min_length=20, max_length=255)
    platform: DevicePlatform
    device_name: str | None = Field(default=None, max_length=160)


class DeviceTokenRead(ORMModel):
    id: uuid.UUID
    platform: DevicePlatform
    device_name: str | None = None
    is_active: bool
    last_seen_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class NotificationOutboxRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    notification_id: uuid.UUID
    channel: NotificationChannel
    status: NotificationOutboxStatus
    attempts: int
    last_error: str | None = None
    scheduled_at: datetime | None = None
    sent_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class NotificationCreate(BaseModel):
    recipient_user_id: uuid.UUID
    type: str
    title: str
    message: str
    severity: NotificationSeverity = "info"
    entity_type: str | None = None
    entity_id: uuid.UUID | None = None
    action_url: str | None = None

    @field_validator("action_url")
    @classmethod
    def validate_action_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        if not value.startswith("/") or value.startswith("//"):
            raise ValueError("Action URL must be an internal relative path")
        return value
