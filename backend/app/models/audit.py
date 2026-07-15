from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, JSON, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin

json_field = JSONB().with_variant(JSON(), "sqlite")


class AuditLog(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "audit_logs"

    company_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    actor_name_snapshot: Mapped[str | None] = mapped_column(String(180))
    actor_email_snapshot: Mapped[str | None] = mapped_column(String(180), index=True)
    actor_role_snapshot: Mapped[str | None] = mapped_column(String(120))

    module: Mapped[str] = mapped_column(String(80), index=True, default="system")
    action: Mapped[str] = mapped_column(String(120), index=True)
    entity_type: Mapped[str] = mapped_column(String(80), index=True, default="system")
    entity_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    entity_label: Mapped[str | None] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text)

    before: Mapped[dict | list | None] = mapped_column(json_field)
    after: Mapped[dict | list | None] = mapped_column(json_field)
    changed_fields: Mapped[dict | list | None] = mapped_column(json_field)
    meta: Mapped[dict | list | None] = mapped_column("metadata", json_field)

    ip_address: Mapped[str | None] = mapped_column(String(80), index=True)
    user_agent: Mapped[str | None] = mapped_column(Text)
    request_id: Mapped[str | None] = mapped_column(String(120), index=True)
    session_id: Mapped[str | None] = mapped_column(String(120))
    route: Mapped[str | None] = mapped_column(String(255))
    http_method: Mapped[str | None] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(20), default="success", index=True)
    error_message: Mapped[str | None] = mapped_column(Text)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)

    actor = relationship("User", lazy="selectin", foreign_keys=[actor_id])

    __table_args__ = (
        Index("ix_audit_company_occurred", "company_id", "occurred_at"),
        Index("ix_audit_actor_occurred", "actor_id", "occurred_at"),
        Index("ix_audit_module_occurred", "module", "occurred_at"),
        Index("ix_audit_action_occurred", "action", "occurred_at"),
        Index("ix_audit_entity_lookup", "entity_type", "entity_id"),
        Index("ix_audit_status_occurred", "status", "occurred_at"),
        Index("ix_audit_company_entity", "company_id", "entity_type", "entity_id", "created_at"),
    )
