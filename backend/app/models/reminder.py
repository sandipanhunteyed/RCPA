import enum
import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class ReminderCategory(str, enum.Enum):
    GENERAL = "general"
    SURVEY = "survey"
    DOCTOR_VISIT = "doctor_visit"
    RETAILER_FOLLOWUP = "retailer_followup"
    HOSPITAL_VISIT = "hospital_visit"
    MEETING = "meeting"
    TOUR_PLAN = "tour_plan"
    EXPENSE = "expense"
    SAMPLE_DISTRIBUTION = "sample_distribution"
    ATTENDANCE = "attendance"
    LEAVE = "leave"
    TRAINING = "training"
    PRODUCT = "product"
    COMPLIANCE = "compliance"
    CUSTOM = "custom"


class ReminderPriority(str, enum.Enum):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    URGENT = "urgent"


class ReminderStatus(str, enum.Enum):
    DRAFT = "draft"
    SCHEDULED = "scheduled"
    ACTIVE = "active"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class ReminderAssignmentType(str, enum.Enum):
    USER = "user"
    ROLE = "role"
    TERRITORY = "territory"
    ALL_COMPANY_USERS = "all_company_users"


class ReminderDeliveryStatus(str, enum.Enum):
    PENDING = "pending"
    DELIVERED = "delivered"
    ACKNOWLEDGED = "acknowledged"
    COMPLETED = "completed"
    FAILED = "failed"


class Reminder(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "reminders"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    title: Mapped[str] = mapped_column(String(180), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(40), default=ReminderCategory.GENERAL.value, index=True)
    priority: Mapped[str] = mapped_column(String(20), default=ReminderPriority.NORMAL.value, index=True)
    start_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    timezone: Mapped[str] = mapped_column(String(80), default="Asia/Kolkata")
    recurrence_rule: Mapped[str | None] = mapped_column(String(255))
    recurrence_end_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default=ReminderStatus.DRAFT.value, index=True)
    requires_acknowledgement: Mapped[bool] = mapped_column(Boolean, default=False)
    action_url: Mapped[str | None] = mapped_column(String(255))
    delivery_channels: Mapped[list[str]] = mapped_column(JSON, default=list)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    __table_args__ = (
        Index("ix_reminders_company_status_due", "company_id", "status", "due_at"),
    )


class ReminderAssignment(UUIDMixin, Base):
    __tablename__ = "reminder_assignments"

    reminder_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("reminders.id", ondelete="CASCADE"), index=True)
    assignment_type: Mapped[str] = mapped_column(String(20), index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    role_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("roles.id", ondelete="SET NULL"), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("ix_reminder_assignments_reminder_type", "reminder_id", "assignment_type"),
    )


class ReminderRecipient(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "reminder_recipients"

    reminder_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("reminders.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    delivery_status: Mapped[str] = mapped_column(String(20), default=ReminderDeliveryStatus.PENDING.value, index=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_notification_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("notifications.id", ondelete="SET NULL"), index=True)

    __table_args__ = (
        Index("ix_reminder_recipients_user_status", "user_id", "delivery_status"),
        UniqueConstraint("reminder_id", "user_id", name="uq_reminder_recipients_reminder_user"),
    )


class ReminderDeliveryLog(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "reminder_delivery_logs"

    reminder_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("reminders.id", ondelete="CASCADE"), index=True)
    recipient_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    notification_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("notifications.id", ondelete="SET NULL"), index=True)
    status: Mapped[str] = mapped_column(String(20), default=ReminderDeliveryStatus.PENDING.value, index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        Index("ix_reminder_delivery_logs_status_scheduled", "status", "scheduled_for"),
        UniqueConstraint("reminder_id", "recipient_user_id", "scheduled_for", name="uq_reminder_delivery_logs_occurrence"),
    )
