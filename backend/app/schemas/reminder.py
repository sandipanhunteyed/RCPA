import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator

from app.models.reminder import ReminderAssignmentType, ReminderCategory, ReminderPriority, ReminderStatus
from app.schemas.common import ORMModel


class ReminderAssignmentIn(BaseModel):
    assignment_type: ReminderAssignmentType
    user_id: uuid.UUID | None = None
    role_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None

    @field_validator("user_id", "role_id", "territory_id")
    @classmethod
    def normalize_empty_uuid(cls, value: uuid.UUID | None) -> uuid.UUID | None:
        return value


class ReminderCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    description: str | None = None
    category: ReminderCategory = ReminderCategory.GENERAL
    priority: ReminderPriority = ReminderPriority.NORMAL
    start_at: datetime | None = None
    due_at: datetime
    timezone: str = "Asia/Kolkata"
    recurrence_rule: str | None = Field(default=None, max_length=255)
    recurrence_end_at: datetime | None = None
    status: ReminderStatus = ReminderStatus.DRAFT
    requires_acknowledgement: bool = False
    action_url: str | None = Field(default=None, max_length=255)
    delivery_channels: list[str] = Field(default_factory=lambda: ["in_app"])
    assignments: list[ReminderAssignmentIn] = Field(default_factory=list)

    @field_validator("delivery_channels")
    @classmethod
    def validate_channels(cls, value: list[str]) -> list[str]:
        channels = [item.strip() for item in value if item and item.strip()]
        if not channels:
            raise ValueError("At least one delivery channel is required")
        return channels

    @field_validator("action_url")
    @classmethod
    def validate_action_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        if not value.startswith("/") or value.startswith("//"):
            raise ValueError("Action URL must be an internal relative path")
        return value


class ReminderUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=180)
    description: str | None = None
    category: ReminderCategory | None = None
    priority: ReminderPriority | None = None
    start_at: datetime | None = None
    due_at: datetime | None = None
    timezone: str | None = None
    recurrence_rule: str | None = Field(default=None, max_length=255)
    recurrence_end_at: datetime | None = None
    status: ReminderStatus | None = None
    requires_acknowledgement: bool | None = None
    action_url: str | None = Field(default=None, max_length=255)
    delivery_channels: list[str] | None = None
    assignments: list[ReminderAssignmentIn] | None = None


class ReminderAssignmentRead(ORMModel):
    id: uuid.UUID
    reminder_id: uuid.UUID
    assignment_type: ReminderAssignmentType
    user_id: uuid.UUID | None = None
    role_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    created_at: datetime


class ReminderRecipientProgress(BaseModel):
    total: int = 0
    delivered: int = 0
    acknowledged: int = 0
    completed: int = 0
    failed: int = 0
    pending: int = 0
    overdue: int = 0


class ReminderAudienceSummary(BaseModel):
    label: str
    users: int = 0
    roles: int = 0
    territories: int = 0
    includes_all_company_users: bool = False


class ReminderRecipientRead(ORMModel):
    id: uuid.UUID
    reminder_id: uuid.UUID
    user_id: uuid.UUID
    user_name: str
    user_email: str | None = None
    user_phone: str | None = None
    role_name: str | None = None
    territory_name: str | None = None
    delivery_status: str
    delivered_at: datetime | None = None
    acknowledged_at: datetime | None = None
    completed_at: datetime | None = None
    last_notification_id: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime


class ReminderDeliveryLogRead(ORMModel):
    id: uuid.UUID
    reminder_id: uuid.UUID
    recipient_user_id: uuid.UUID
    recipient_name: str
    recipient_email: str | None = None
    scheduled_for: datetime
    notification_id: uuid.UUID | None = None
    status: str
    attempts: int
    last_error: str | None = None
    sent_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ReminderAuditRead(BaseModel):
    id: str
    action: str
    actor_id: str | None = None
    actor_name: str | None = None
    before: dict[str, Any] | None = None
    after: dict[str, Any] | None = None
    created_at: str


class ReminderBulkActionRequest(BaseModel):
    ids: list[uuid.UUID] = Field(default_factory=list, min_length=1)


class ReminderBulkActionResult(BaseModel):
    processed: int = 0
    skipped: int = 0


class ReminderRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    created_by_user_id: uuid.UUID | None = None
    created_by_name: str | None = None
    title: str
    description: str | None = None
    category: ReminderCategory
    priority: ReminderPriority
    start_at: datetime | None = None
    due_at: datetime
    timezone: str
    recurrence_rule: str | None = None
    recurrence_end_at: datetime | None = None
    status: ReminderStatus
    requires_acknowledgement: bool
    action_url: str | None = None
    delivery_channels: list[str]
    cancelled_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    audience_summary: ReminderAudienceSummary
    recipient_progress: ReminderRecipientProgress
    assignments: list[ReminderAssignmentRead] = Field(default_factory=list)
    my_delivery_status: str | None = None
    my_acknowledged_at: datetime | None = None
    my_completed_at: datetime | None = None


class ReminderSummary(BaseModel):
    due_today: int = 0
    upcoming: int = 0
    overdue: int = 0
    completed: int = 0
    scheduled: int = 0
    cancelled: int = 0
