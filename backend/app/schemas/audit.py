from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class AuditLogListItem(BaseModel):
    id: uuid.UUID
    company_id: uuid.UUID | None = None
    actor_user_id: uuid.UUID | None = None
    actor_name: str | None = None
    actor_email: str | None = None
    actor_role: str | None = None
    module: str
    action: str
    entity_type: str | None = None
    entity_id: str | None = None
    entity_label: str | None = None
    description: str | None = None
    status: str
    ip_address: str | None = None
    request_id: str | None = None
    occurred_at: datetime


class AuditLogDetail(AuditLogListItem):
    route: str | None = None
    http_method: str | None = None
    user_agent: str | None = None
    session_id: str | None = None
    changed_fields: dict[str, Any] | list[Any] | None = None
    before_data: dict[str, Any] | list[Any] | None = None
    after_data: dict[str, Any] | list[Any] | None = None
    metadata: dict[str, Any] | list[Any] | None = None
    error_message: str | None = None
    created_at: datetime


class AuditLogPage(BaseModel):
    items: list[AuditLogListItem]
    page: int
    size: int
    total: int
    pages: int


class AuditLogSummary(BaseModel):
    today: int
    failed_today: int
    security_events_today: int
    active_users_today: int
    exports_today: int
    imports_today: int
