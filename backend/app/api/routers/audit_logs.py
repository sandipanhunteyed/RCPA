from __future__ import annotations

import csv
import io
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.models.user import User
from app.schemas.audit import AuditLogDetail, AuditLogPage, AuditLogSummary
from app.services.audit_service import audit, export_audit_logs, get_audit_log, get_audit_summary, list_audit_logs
from app.services.export_service import xlsx_table_response

router = APIRouter(prefix="/audit-logs", tags=["audit-logs"])


@router.get("/summary", response_model=AuditLogSummary)
async def summary(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("audit_logs.view")),
) -> AuditLogSummary:
    return await get_audit_summary(db, user=user)


@router.get("/export.csv")
async def export_csv(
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
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("audit_logs.export")),
):
    rows = await export_audit_logs(db, user=user, search=search, actor_user_id=actor_user_id, actor_email=actor_email, module=module, action=action, entity_type=entity_type, entity_id=entity_id, status=status, date_from=date_from, date_to=date_to, ip_address=ip_address, request_id=request_id, sort=sort)
    buffer = io.StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["Time", "User", "Action"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(rows)
    return Response(buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="audit-logs.csv"'})


@router.get("/export.xlsx")
async def export_xlsx(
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
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("audit_logs.export")),
):
    rows = await export_audit_logs(db, user=user, search=search, actor_user_id=actor_user_id, actor_email=actor_email, module=module, action=action, entity_type=entity_type, entity_id=entity_id, status=status, date_from=date_from, date_to=date_to, ip_address=ip_address, request_id=request_id, sort=sort)
    headers = list(rows[0].keys()) if rows else ["Time", "User", "Action"]
    values = [[row.get(header) for header in headers] for row in rows]
    return xlsx_table_response(headers, values, "audit-logs.xlsx")


@router.get("", response_model=AuditLogPage)
async def list_route(
    page: int = 1,
    size: int = 25,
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
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("audit_logs.view")),
) -> AuditLogPage:
    items, total, pages = await list_audit_logs(db, user=user, page=page, size=size, search=search, actor_user_id=actor_user_id, actor_email=actor_email, module=module, action=action, entity_type=entity_type, entity_id=entity_id, status=status, date_from=date_from, date_to=date_to, ip_address=ip_address, request_id=request_id, exclude_refresh=exclude_refresh, sort=sort)
    return AuditLogPage(items=items, page=page, size=size, total=total, pages=pages)


@router.get("/{audit_id}", response_model=AuditLogDetail)
async def detail_route(
    audit_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("audit_logs.view")),
) -> AuditLogDetail:
    item = await get_audit_log(db, user=user, audit_id=audit_id)
    if not item:
        raise HTTPException(404, "Audit log not found")
    return item


class ClientAuditEventIn(BaseModel):
    module: str = Field(default="navigation", max_length=60)
    action: str = Field(min_length=1, max_length=80)
    entity_label: str | None = Field(default=None, max_length=180)
    description: str | None = Field(default=None, max_length=500)
    route: str | None = Field(default=None, max_length=255)


@router.post("/client-event")
async def record_client_audit_event(
    data: ClientAuditEventIn,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    await audit(
        db,
        user.company_id,
        user.id,
        "ui_activity",
        None,
        data.action,
        after={"route": data.route, "label": data.entity_label},
        request=request,
        entity_label=data.entity_label,
        description=data.description,
        module=data.module,
    )
    await db.commit()
    return {"ok": True}
