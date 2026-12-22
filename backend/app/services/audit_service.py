from __future__ import annotations

import math
import uuid
from collections.abc import Iterable
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import Request
from sqlalchemy import Select, String, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.request_context import get_current_request
from app.core.security import decode_token_payload, utcnow
from app.models.audit import AuditLog
from app.models.user import User
from app.schemas.audit import AuditLogDetail, AuditLogListItem, AuditLogSummary

SENSITIVE_KEYS = {
    "password",
    "password_hash",
    "hashed_password",
    "current_password",
    "new_password",
    "access_token",
    "refresh_token",
    "secret",
    "api_key",
    "authorization",
    "cookie",
    "smtp_password",
}
SENSITIVE_FIELD_HINTS = ("password", "token", "secret", "authorization", "cookie", "api_key")
MASKED_FIELD_HINTS = ("phone", "email", "address")
DISPLAY_TZ = ZoneInfo("Asia/Kolkata")
MODULE_ALIASES = {
    "auth_session": "authentication",
    "users": "users",
    "roles": "roles",
    "companies": "masters",
    "products": "masters",
    "retailers": "masters",
    "competitors": "masters",
    "doctors": "masters",
    "hospitals": "masters",
    "territories": "masters",
    "specialities": "masters",
    "degrees": "masters",
    "survey_entry": "survey",
    "survey_template": "templates",
    "survey_template_field": "templates",
    "reminder": "reminders",
    "report": "reports",
    "notification": "notifications",
    "tour_plan": "tour_plans",
    "tour_plan_day": "tour_plans",
    "doctor_visit": "visits",
    "stockist_visit": "visits",
    "retailer_visit": "visits",
    "field_meeting": "visits",
    "doctor_camp": "camps",
    "doctor_brf": "brf",
    "ta_expense": "ta_expenses",
    "mr_target": "targets",
    "inventory": "inventory",
    "stock_ledger": "inventory",
    "party_bill": "billing",
    "campaign": "campaigns",
    "order": "orders",
    "employee": "users",
}
ACTION_ALIASES = {
    ("auth_session", "login"): "auth.login",
    ("auth_session", "logout"): "auth.logout",
    ("auth_session", "logout_all"): "auth.logout_all",
    ("auth_session", "refresh_rotate"): "auth.refresh_rotated",
    ("auth_session", "revoke"): "auth.session_revoked",
    ("users", "create"): "user.created",
    ("users", "update"): "user.updated",
    ("users", "delete"): "user.deleted",
    ("users", "activate"): "user.activated",
    ("users", "deactivate"): "user.deactivated",
    ("users", "reset_password"): "user.password_reset",
    ("roles", "update_permissions"): "role.permissions_updated",
    ("survey_entry", "create"): "survey.draft_created",
    ("survey_entry", "update"): "survey.draft_updated",
    ("survey_entry", "submitted"): "survey.submitted",
    ("survey_entry", "archived"): "survey.archived",
    ("survey_entry", "delete"): "survey.deleted",
    ("survey_template", "create"): "template.created",
    ("survey_template", "update"): "template.updated",
    ("survey_template", "delete"): "template.deleted",
    ("survey_template_field", "create"): "template.field_added",
    ("survey_template_field", "update"): "template.field_updated",
    ("survey_template_field", "delete"): "template.field_deleted",
    ("survey_template_field", "reorder"): "template.field_reordered",
    ("report", "view"): "report.opened",
    ("report", "export_csv"): "report.exported_csv",
    ("report", "export_xlsx"): "report.exported_xlsx",
    ("report", "export_pdf"): "report.exported_pdf",
    ("notification", "preference_update"): "notification.preference_updated",
}


def _normalize_module(entity_type: str | None, module: str | None = None) -> str:
    if module:
        return module
    return MODULE_ALIASES.get(entity_type or "", entity_type or "system")


def _normalize_action(entity_type: str | None, action: str, module: str) -> str:
    alias = ACTION_ALIASES.get((entity_type or "", action))
    if alias:
        return alias
    safe_action = action.strip().lower().replace("-", "_").replace(" ", "_")
    if "." in safe_action:
        return safe_action
    return f"{module}.{safe_action}"


def _is_secret_key(key: str) -> bool:
    lowered = key.lower()
    return lowered in SENSITIVE_KEYS or any(hint in lowered for hint in SENSITIVE_FIELD_HINTS)


def _mask_email(value: str) -> str:
    if "@" not in value:
        return "***"
    local, domain = value.split("@", 1)
    visible = local[:1] if local else "*"
    return f"{visible}***@{domain}"


def _mask_phone(value: str) -> str:
    digits = "".join(ch for ch in value if ch.isdigit())
    if len(digits) < 4:
        return "****"
    return f"{digits[:2]}******{digits[-2:]}"


def _sanitize_value(value: Any, *, hide_personal: bool = False, key_hint: str | None = None) -> Any:
    if isinstance(value, dict):
        return {key: _sanitize_value(val, hide_personal=hide_personal, key_hint=key) for key, val in value.items() if not _is_secret_key(key)}
    if isinstance(value, list):
        return [_sanitize_value(item, hide_personal=hide_personal, key_hint=key_hint) for item in value]
    if isinstance(value, tuple):
        return [_sanitize_value(item, hide_personal=hide_personal, key_hint=key_hint) for item in value]
    if isinstance(value, set):
        return [_sanitize_value(item, hide_personal=hide_personal, key_hint=key_hint) for item in sorted(value, key=lambda item: str(item))]
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, ZoneInfo):
        return str(value)
    if key_hint and isinstance(value, str):
        lowered = key_hint.lower()
        if _is_secret_key(lowered):
            return "[REDACTED]"
        if hide_personal and "email" in lowered:
            return _mask_email(value)
        if hide_personal and "phone" in lowered:
            return _mask_phone(value)
        if hide_personal and "address" in lowered:
            return "[MASKED]"
    return value


def _build_changed_fields(before: Any, after: Any) -> dict[str, Any] | list[Any] | None:
    if not isinstance(before, dict) or not isinstance(after, dict):
        return None
    changes: dict[str, Any] = {}
    for key in sorted(set(before) | set(after)):
        if before.get(key) != after.get(key):
            changes[key] = {"before": before.get(key), "after": after.get(key)}
    return changes or None


def _resolve_request(request: Request | None = None) -> Request | None:
    return request or get_current_request()


def _request_meta(request: Request | None) -> dict[str, Any]:
    if not request:
        return {
            "ip_address": None,
            "user_agent": None,
            "request_id": None,
            "route": None,
            "http_method": None,
            "session_id": None,
        }
    session_id = getattr(request.state, "session_id", None)
    auth = request.headers.get("authorization")
    if not session_id and auth and auth.lower().startswith("bearer "):
        try:
            payload = decode_token_payload(auth.split(" ", 1)[1], "access")
            session_id = payload.get("sid")
        except Exception:
            session_id = None
    return {
        "ip_address": request.client.host if request.client else None,
        "user_agent": request.headers.get("user-agent"),
        "request_id": getattr(request.state, "request_id", None),
        "route": request.url.path if request.url else None,
        "http_method": request.method,
        "session_id": str(session_id) if session_id else None,
    }


def _serialize_row(row: AuditLog, *, can_view_sensitive: bool) -> AuditLogListItem:
    actor_name = row.actor_name_snapshot or (row.actor.name if row.actor else None)
    actor_email = row.actor_email_snapshot or (row.actor.email if row.actor else None)
    actor_role = row.actor_role_snapshot or (row.actor.role.name if row.actor and row.actor.role else None)
    if not can_view_sensitive and actor_email:
        actor_email = _mask_email(actor_email)
    return AuditLogListItem(
        id=row.id,
        company_id=row.company_id,
        actor_user_id=row.actor_id,
        actor_name=actor_name,
        actor_email=actor_email,
        actor_role=actor_role,
        module=row.module or _normalize_module(row.entity_type),
        action=row.action,
        entity_type=row.entity_type,
        entity_id=str(row.entity_id) if row.entity_id else None,
        entity_label=row.entity_label,
        description=row.description,
        status=row.status or "success",
        ip_address=row.ip_address,
        request_id=row.request_id,
        occurred_at=row.occurred_at or row.created_at,
    )


def _serialize_detail(row: AuditLog, *, can_view_sensitive: bool) -> AuditLogDetail:
    base = _serialize_row(row, can_view_sensitive=can_view_sensitive)
    hide_personal = not can_view_sensitive
    return AuditLogDetail(
        **base.model_dump(),
        route=row.route,
        http_method=row.http_method,
        user_agent=row.user_agent,
        session_id=row.session_id,
        changed_fields=_sanitize_value(row.changed_fields, hide_personal=hide_personal),
        before_data=_sanitize_value(row.before, hide_personal=hide_personal),
        after_data=_sanitize_value(row.after, hide_personal=hide_personal),
        metadata=_sanitize_value(row.meta, hide_personal=hide_personal),
        error_message=row.error_message,
        created_at=row.created_at,
    )


async def record_event(
    db: AsyncSession,
    actor: User | None,
    action: str,
    module: str,
    *,
    entity_type: str | None = None,
    entity_id: uuid.UUID | None = None,
    entity_label: str | None = None,
    description: str | None = None,
    before_data: dict[str, Any] | list[Any] | None = None,
    after_data: dict[str, Any] | list[Any] | None = None,
    metadata: dict[str, Any] | list[Any] | None = None,
    status: str = "success",
    request: Request | None = None,
    error_message: str | None = None,
    company_id: uuid.UUID | None = None,
    occurred_at: datetime | None = None,
) -> AuditLog:
    req = _resolve_request(request)
    req_meta = _request_meta(req)
    safe_before = _sanitize_value(before_data)
    safe_after = _sanitize_value(after_data)
    safe_meta = _sanitize_value(metadata)
    log = AuditLog(
        company_id=company_id or (actor.company_id if actor else None),
        actor_id=actor.id if actor else None,
        actor_name_snapshot=actor.name if actor else None,
        actor_email_snapshot=actor.email if actor else None,
        actor_role_snapshot=actor.role.name if actor and actor.role else None,
        module=module,
        action=action,
        entity_type=entity_type or "system",
        entity_id=entity_id,
        entity_label=entity_label,
        description=description,
        before=safe_before,
        after=safe_after,
        changed_fields=_build_changed_fields(safe_before, safe_after),
        meta=safe_meta,
        ip_address=req_meta["ip_address"],
        user_agent=req_meta["user_agent"],
        request_id=req_meta["request_id"],
        session_id=req_meta["session_id"],
        route=req_meta["route"],
        http_method=req_meta["http_method"],
        status=status,
        error_message=error_message,
        occurred_at=occurred_at or utcnow(),
    )
    db.add(log)
    await db.flush()
    active_req = request or get_current_request()
    if active_req is not None:
        active_req.state.audit_logged = True
    return log


async def audit(
    db: AsyncSession,
    company_id: uuid.UUID | None,
    actor_id: uuid.UUID | None,
    entity_type: str,
    entity_id: uuid.UUID | None,
    action: str,
    before: dict[str, Any] | list[Any] | None = None,
    after: dict[str, Any] | list[Any] | None = None,
    *,
    request: Request | None = None,
    entity_label: str | None = None,
    description: str | None = None,
    metadata: dict[str, Any] | list[Any] | None = None,
    status: str = "success",
    error_message: str | None = None,
    module: str | None = None,
) -> AuditLog:
    actor = await db.get(User, actor_id) if actor_id else None
    resolved_module = _normalize_module(entity_type, module)
    normalized_action = _normalize_action(entity_type, action, resolved_module)
    return await record_event(
        db,
        actor,
        normalized_action,
        resolved_module,
        entity_type=entity_type,
        entity_id=entity_id,
        entity_label=entity_label,
        description=description,
        before_data=before,
        after_data=after,
        metadata=metadata,
        status=status,
        request=request,
        error_message=error_message,
        company_id=company_id or (actor.company_id if actor else None),
    )


def _apply_filters(stmt: Select, *, company_id: uuid.UUID, search: str | None = None, actor_user_id: uuid.UUID | None = None, actor_email: str | None = None, module: str | None = None, action: str | None = None, entity_type: str | None = None, entity_id: uuid.UUID | None = None, status: str | None = None, date_from: date | None = None, date_to: date | None = None, ip_address: str | None = None, request_id: str | None = None, exclude_refresh: bool = False) -> Select:
    stmt = stmt.where(AuditLog.company_id == company_id)
    if exclude_refresh:
        stmt = stmt.where(~AuditLog.action.in_(["auth.refresh_rotated", "auth.refresh_invalid", "refresh_rotate", "refresh_invalid"]))
    if actor_user_id:
        stmt = stmt.where(AuditLog.actor_id == actor_user_id)
    if actor_email:
        stmt = stmt.where(func.lower(func.coalesce(AuditLog.actor_email_snapshot, "")).contains(actor_email.lower()))
    if module:
        stmt = stmt.where(AuditLog.module == module)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id)
    if status:
        stmt = stmt.where(AuditLog.status == status)
    if ip_address:
        stmt = stmt.where(func.coalesce(AuditLog.ip_address, "").contains(ip_address))
    if request_id:
        stmt = stmt.where(func.coalesce(AuditLog.request_id, "").contains(request_id))
    if date_from:
        local_start = datetime.combine(date_from, time.min).replace(tzinfo=DISPLAY_TZ).astimezone(ZoneInfo("UTC"))
        stmt = stmt.where(AuditLog.occurred_at >= local_start)
    if date_to:
        local_end = datetime.combine(date_to, time.max).replace(tzinfo=DISPLAY_TZ).astimezone(ZoneInfo("UTC"))
        stmt = stmt.where(AuditLog.occurred_at <= local_end)
    if search:
        needle = f"%{search.strip().lower()}%"
        stmt = stmt.where(or_(
            func.lower(func.coalesce(AuditLog.actor_name_snapshot, "")).like(needle),
            func.lower(func.coalesce(AuditLog.actor_email_snapshot, "")).like(needle),
            func.lower(func.coalesce(AuditLog.action, "")).like(needle),
            func.lower(func.coalesce(AuditLog.module, "")).like(needle),
            func.lower(func.coalesce(AuditLog.entity_label, "")).like(needle),
            func.lower(func.coalesce(func.cast(AuditLog.entity_id, String), "")).like(needle),
            func.lower(func.coalesce(AuditLog.request_id, "")).like(needle),
            func.lower(func.coalesce(AuditLog.ip_address, "")).like(needle),
        ))
    return stmt


SORT_FIELDS = {
    "occurred_at": AuditLog.occurred_at,
    "module": AuditLog.module,
    "action": AuditLog.action,
    "status": AuditLog.status,
    "actor_email": AuditLog.actor_email_snapshot,
}


async def list_audit_logs(
    db: AsyncSession,
    *,
    user: User,
    page: int,
    size: int,
    search: str | None = None,
    actor_user_id: uuid.UUID | None = None,
    actor_email: str | None = None,
    module: str | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    entity_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    ip_address: str | None = None,
    request_id: str | None = None,
    exclude_refresh: bool = False,
    sort: str = "-occurred_at",
) -> tuple[list[AuditLogListItem], int, int]:
    can_view_sensitive = "audit_logs.view_sensitive" in {permission.code for permission in user.role.permissions}
    stmt = select(AuditLog).options()
    stmt = _apply_filters(stmt, company_id=user.company_id, search=search, actor_user_id=actor_user_id, actor_email=actor_email, module=module, action=action, entity_type=entity_type, entity_id=entity_id, status=status, date_from=date_from, date_to=date_to, ip_address=ip_address, request_id=request_id, exclude_refresh=exclude_refresh)
    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = int((await db.scalar(count_stmt)) or 0)
    sort_field = SORT_FIELDS.get(sort.lstrip("-"), AuditLog.occurred_at)
    stmt = stmt.order_by(sort_field.desc() if sort.startswith("-") else sort_field.asc())
    stmt = stmt.offset((page - 1) * size).limit(size)
    rows = list((await db.scalars(stmt)).all())
    return ([_serialize_row(row, can_view_sensitive=can_view_sensitive) for row in rows], total, math.ceil(total / size) if total else 0)


async def get_audit_log(db: AsyncSession, *, user: User, audit_id: uuid.UUID) -> AuditLogDetail | None:
    row = await db.get(AuditLog, audit_id)
    if not row or row.company_id != user.company_id:
        return None
    can_view_sensitive = "audit_logs.view_sensitive" in {permission.code for permission in user.role.permissions}
    return _serialize_detail(row, can_view_sensitive=can_view_sensitive)


async def get_audit_summary(db: AsyncSession, *, user: User) -> AuditLogSummary:
    local_now = datetime.now(DISPLAY_TZ)
    start_utc = local_now.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(ZoneInfo("UTC"))
    base = select(AuditLog).where(AuditLog.company_id == user.company_id, AuditLog.occurred_at >= start_utc)
    rows = list((await db.scalars(base)).all())
    active_users = {str(row.actor_id) for row in rows if row.actor_id}
    return AuditLogSummary(
        today=len(rows),
        failed_today=sum(1 for row in rows if row.status == "failed"),
        security_events_today=sum(1 for row in rows if row.module in {"authentication", "security"} or row.status == "denied"),
        active_users_today=len(active_users),
        exports_today=sum(1 for row in rows if ".export" in row.action or row.action.endswith("_exported") or "export" in row.action),
        imports_today=sum(1 for row in rows if ".import" in row.action or row.action.endswith("_imported") or "import" in row.action),
    )


async def export_audit_logs(
    db: AsyncSession,
    *,
    user: User,
    search: str | None = None,
    actor_user_id: uuid.UUID | None = None,
    actor_email: str | None = None,
    module: str | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    entity_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    ip_address: str | None = None,
    request_id: str | None = None,
    sort: str = "-occurred_at",
) -> list[dict[str, Any]]:
    items, _, _ = await list_audit_logs(
        db,
        user=user,
        page=1,
        size=5000,
        search=search,
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        module=module,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        status=status,
        date_from=date_from,
        date_to=date_to,
        ip_address=ip_address,
        request_id=request_id,
        sort=sort,
    )
    return [
        {
            "Time": item.occurred_at.astimezone(DISPLAY_TZ).strftime("%d-%m-%Y %I:%M %p"),
            "User": item.actor_name or "System",
            "Email": item.actor_email or "-",
            "Role": item.actor_role or "-",
            "Module": item.module,
            "Action": item.action,
            "Record": item.entity_label or item.entity_type or "-",
            "Record ID": item.entity_id or "-",
            "Status": item.status,
            "IP Address": item.ip_address or "-",
            "Request ID": item.request_id or "-",
            "Description": item.description or "-",
        }
        for item in items
    ]
