from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import date, datetime, timedelta
from typing import Any

import jwt
from fastapi import HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import ALGORITHM, hash_password, utcnow
from app.models.master import Territory
from app.models.user import Role, User
from app.models.workforce import Designation, Division
from app.schemas.notification import NotificationCreate
from app.schemas.workforce import EmployeeImportCommitResponse, EmployeeImportCommitResult, EmployeeImportPreviewResponse, EmployeeImportRowPreview
from app.services.audit_service import audit
from app.services.employee_assignment_service import set_primary_manager_assignment, set_primary_territory_assignment
from app.services.master_csv_service import csv_response_with_headers, import_metadata_payload, normalize_indian_phone, sample_csv_response
from app.services.master_import_service import load_csv_rows, normalize_headers, validate_headers
from app.services.notification_service import notification_service
from app.services.organization_service import validate_manager_assignment, visible_user_ids
from app.services.workforce_service import _employee_read, _ensure_unique_employee_code, _get_active_company_record, _get_role

ALLOWED_WORK_TYPES = {"on_field", "office", "hybrid", "remote"}


async def _safe_notify(db: AsyncSession, *, actor: User, payload: NotificationCreate) -> None:
    try:
        await notification_service.notify_user(
            db,
            company_id=actor.company_id,
            recipient_user_id=payload.recipient_user_id,
            payload=payload,
        )
    except Exception:
        pass
ALLOWED_EMPLOYMENT_STATUSES = {"active", "inactive", "on_hold", "probation", "resigned", "terminated", "on_leave"}
ACCOUNT_STATUS_MAP = {
    "active": True,
    "inactive": False,
    "true": True,
    "false": False,
    "1": True,
    "0": False,
    "yes": True,
    "no": False,
}


def employee_sample_csv_response() -> Response:
    return sample_csv_response("employees")


def employee_import_metadata() -> dict[str, Any]:
    return import_metadata_payload("employees")


def _preview_token_for_content(*, actor: User, content: str) -> str:
    payload = {
        "sub": str(actor.id),
        "type": "employee_import_preview",
        "company_id": str(actor.company_id),
        "content_sha": hashlib.sha256(content.encode("utf-8")).hexdigest(),
        "iat": utcnow(),
        "exp": utcnow() + timedelta(minutes=20),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def _verify_preview_token(*, actor: User, content: str, token: str) -> None:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise HTTPException(422, "Invalid preview token") from exc
    if payload.get("type") != "employee_import_preview" or payload.get("sub") != str(actor.id) or payload.get("company_id") != str(actor.company_id):
        raise HTTPException(422, "Preview token does not match the current user")
    if payload.get("content_sha") != hashlib.sha256(content.encode("utf-8")).hexdigest():
        raise HTTPException(422, "Preview token does not match the uploaded file")


def _normalize_work_type(value: str | None) -> str | None:
    if value is None or value == "":
        return None
    normalized = value.strip().lower().replace("-", "_").replace(" ", "_")
    if normalized == "onfield":
        normalized = "on_field"
    if normalized not in ALLOWED_WORK_TYPES:
        raise ValueError(f"Unsupported work_type '{value}'")
    return normalized


def _normalize_employment_status(value: str | None) -> str | None:
    if value is None or value == "":
        return None
    normalized = value.strip().lower().replace("-", "_").replace(" ", "_")
    if normalized not in ALLOWED_EMPLOYMENT_STATUSES:
        raise ValueError(f"Unsupported employment_status '{value}'")
    return normalized


def _normalize_account_status(value: str | None) -> bool | None:
    if value is None or value == "":
        return None
    normalized = value.strip().lower()
    if normalized not in ACCOUNT_STATUS_MAP:
        raise ValueError(f"Unsupported account_status '{value}'")
    return ACCOUNT_STATUS_MAP[normalized]


def _parse_joining_date(value: str | None) -> date | None:
    if not value:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    raise ValueError("joining_date must be in YYYY-MM-DD or DD-MM-YYYY format")


async def _resolve_role(db: AsyncSession, *, company_id: uuid.UUID, value: str | None) -> Role | None:
    if not value:
        return None
    stmt = select(Role).where(Role.company_id == company_id, Role.is_deleted.is_(False), Role.is_active.is_(True))
    rows = list((await db.scalars(stmt)).all())
    for row in rows:
        if row.code.lower() == value.strip().lower() or row.name.strip().lower() == value.strip().lower():
            return row
    return None


async def _resolve_company_master(db: AsyncSession, *, model: type, company_id: uuid.UUID, value: str | None) -> Any | None:
    if not value:
        return None
    stmt = select(model).where(model.company_id == company_id, model.is_deleted.is_(False))
    rows = list((await db.scalars(stmt)).all())
    for row in rows:
        code = getattr(row, "code", None)
        if code and str(code).strip().lower() == value.strip().lower():
            return row
    for row in rows:
        if str(getattr(row, "name", "")).strip().lower() == value.strip().lower():
            return row
    return None


async def _resolve_territory(db: AsyncSession, *, company_id: uuid.UUID, value: str | None) -> Territory | None:
    if not value:
        return None
    stmt = select(Territory).where(Territory.company_id == company_id, Territory.is_deleted.is_(False))
    rows = list((await db.scalars(stmt)).all())
    for row in rows:
        if (row.name and row.name.strip().lower() == value.strip().lower()) or (row.area and row.area.strip().lower() == value.strip().lower()):
            return row
    return None


async def _resolve_user_by_employee_code_or_name(db: AsyncSession, *, company_id: uuid.UUID, value: str | None) -> User | None:
    if not value:
        return None
    stmt = select(User).where(User.company_id == company_id, User.is_deleted.is_(False))
    rows = list((await db.scalars(stmt)).all())
    for row in rows:
        if row.employee_code and row.employee_code.strip().lower() == value.strip().lower():
            return row
    for row in rows:
        if row.name.strip().lower() == value.strip().lower() or row.email.strip().lower() == value.strip().lower():
            return row
    return None


async def _find_existing_employee(db: AsyncSession, *, company_id: uuid.UUID, employee_code: str | None, email: str | None) -> User | None:
    if employee_code:
        existing = await db.scalar(select(User).where(User.company_id == company_id, User.employee_code == employee_code, User.is_deleted.is_(False)))
        if existing:
            return existing
    if email:
        existing = await db.scalar(select(User).where(User.company_id == company_id, User.email == email, User.is_deleted.is_(False)))
        if existing:
            return existing
    return None


async def _preview_rows(db: AsyncSession, *, actor: User, content: str) -> EmployeeImportPreviewResponse:
    headers, rows = load_csv_rows(content)
    header_errors = validate_headers("employees", headers)
    preview_rows: list[EmployeeImportRowPreview] = []
    file_employee_codes: dict[str, int] = {}
    file_emails: dict[str, int] = {}
    created = 0
    updated = 0
    skipped = 0
    failed = 0
    valid_rows = 0
    all_errors: list[dict[str, Any]] = list(header_errors)

    for index, source_row in enumerate(rows, start=2):
        row = normalize_headers(source_row)
        if not any(value for value in row.values()):
            skipped += 1
            preview_rows.append(EmployeeImportRowPreview(row_number=index, original_data=row, normalized_data={}, action="skip", status="warning", warnings=["Blank row skipped."], errors=[], resolved_references={}))
            continue

        errors: list[dict[str, str]] = []
        warnings: list[str] = []
        normalized: dict[str, Any] = {}
        resolved_references: dict[str, dict[str, str] | None] = {}

        employee_code = (row.get("employee_code") or "").strip().upper()
        name = (row.get("name") or "").strip()
        email = (row.get("email") or "").strip().lower()
        role_code = row.get("role_code") or None
        designation_code = row.get("designation_code") or None
        division_code = row.get("division_code") or None
        manager_employee_code = row.get("manager_employee_code") or None
        territory_code = row.get("territory_code") or None

        if not employee_code:
            errors.append({"field": "employee_code", "message": "employee_code is required"})
        if not name:
            errors.append({"field": "name", "message": "name is required"})
        if not email:
            errors.append({"field": "email", "message": "email is required"})

        if employee_code:
            if employee_code in file_employee_codes:
                errors.append({"field": "employee_code", "message": f"Duplicate employee_code also used in row {file_employee_codes[employee_code]}"})
            else:
                file_employee_codes[employee_code] = index
        if email:
            if email in file_emails:
                errors.append({"field": "email", "message": f"Duplicate email also used in row {file_emails[email]}"})
            else:
                file_emails[email] = index

        try:
            normalized["phone"] = normalize_indian_phone(row.get("phone")) if row.get("phone") else None
        except ValueError as exc:
            errors.append({"field": "phone", "message": str(exc)})
        try:
            normalized["work_type"] = _normalize_work_type(row.get("work_type"))
        except ValueError as exc:
            errors.append({"field": "work_type", "message": str(exc)})
        try:
            normalized["employment_status"] = _normalize_employment_status(row.get("employment_status"))
        except ValueError as exc:
            errors.append({"field": "employment_status", "message": str(exc)})
        try:
            normalized["joining_date"] = _parse_joining_date(row.get("joining_date"))
        except ValueError as exc:
            errors.append({"field": "joining_date", "message": str(exc)})
        try:
            normalized["is_active"] = _normalize_account_status(row.get("account_status"))
        except ValueError as exc:
            errors.append({"field": "account_status", "message": str(exc)})

        role = await _resolve_role(db, company_id=actor.company_id, value=role_code)
        if role_code and not role:
            errors.append({"field": "role_code", "message": f"Could not resolve role '{role_code}'"})
        if role:
            normalized["role_id"] = str(role.id)
            resolved_references["role"] = {"id": str(role.id), "name": role.name, "code": role.code}

        designation = await _resolve_company_master(db, model=Designation, company_id=actor.company_id, value=designation_code)
        if designation_code and not designation:
            errors.append({"field": "designation_code", "message": f"Could not resolve designation '{designation_code}'"})
        elif designation and not designation.is_active:
            errors.append({"field": "designation_code", "message": f"Designation '{designation_code}' is inactive"})
        if designation:
            normalized["designation_id"] = str(designation.id)
            resolved_references["designation"] = {"id": str(designation.id), "name": designation.name, "code": designation.code or ""}

        division = await _resolve_company_master(db, model=Division, company_id=actor.company_id, value=division_code)
        if division_code and not division:
            errors.append({"field": "division_code", "message": f"Could not resolve division '{division_code}'"})
        elif division and not division.is_active:
            errors.append({"field": "division_code", "message": f"Division '{division_code}' is inactive"})
        if division:
            normalized["division_id"] = str(division.id)
            resolved_references["division"] = {"id": str(division.id), "name": division.name, "code": division.code or ""}

        territory = await _resolve_territory(db, company_id=actor.company_id, value=territory_code)
        if territory_code and not territory:
            errors.append({"field": "territory_code", "message": f"Could not resolve territory '{territory_code}'"})
        elif territory and not territory.is_active:
            errors.append({"field": "territory_code", "message": f"Territory '{territory_code}' is inactive"})
        if territory:
            normalized["territory_id"] = str(territory.id)
            resolved_references["territory"] = {"id": str(territory.id), "name": territory.name, "code": territory.name}

        manager = await _resolve_user_by_employee_code_or_name(db, company_id=actor.company_id, value=manager_employee_code)
        if manager_employee_code and not manager:
            errors.append({"field": "manager_employee_code", "message": f"Could not resolve manager '{manager_employee_code}'"})
        elif manager and not manager.is_active:
            errors.append({"field": "manager_employee_code", "message": f"Manager '{manager_employee_code}' is inactive"})
        if manager and manager.employee_code == employee_code:
            errors.append({"field": "manager_employee_code", "message": "A user cannot be their own manager"})
        if manager:
            normalized["manager_id"] = str(manager.id)
            resolved_references["manager"] = {"id": str(manager.id), "name": manager.name, "code": manager.employee_code or ""}

        existing = await _find_existing_employee(db, company_id=actor.company_id, employee_code=employee_code or None, email=email or None)
        if existing and manager:
            try:
                await validate_manager_assignment(db, actor=actor, target_user=existing, manager_id=manager.id)
            except HTTPException as exc:
                errors.append({"field": "manager_employee_code", "message": str(exc.detail)})

        if not existing:
            warnings.append("A secure temporary password will be generated for new employee accounts.")

        normalized.update(
            {
                "employee_code": employee_code or None,
                "name": name or None,
                "email": email or None,
            }
        )

        if errors:
            failed += 1
            preview_rows.append(EmployeeImportRowPreview(row_number=index, original_data=row, normalized_data=normalized, action="invalid", status="invalid", warnings=warnings, errors=errors, resolved_references=resolved_references))
            all_errors.extend({"row": index, **error} for error in errors)
            continue

        if existing:
            updated += 1
            action = "update"
        else:
            created += 1
            action = "create"
        valid_rows += 1
        preview_rows.append(EmployeeImportRowPreview(row_number=index, original_data=row, normalized_data=normalized, action=action, status="warning" if warnings else "valid", warnings=warnings, errors=[], resolved_references=resolved_references))

    return EmployeeImportPreviewResponse(
        preview_token=_preview_token_for_content(actor=actor, content=content),
        total_rows=len(rows),
        valid_rows=valid_rows,
        created=created,
        updated=updated,
        skipped=skipped,
        failed=failed + len(header_errors),
        rows=preview_rows,
        errors=all_errors,
    )


async def preview_employee_import(db: AsyncSession, *, actor: User, content: str, request: Request | None = None) -> EmployeeImportPreviewResponse:
    preview = await _preview_rows(db, actor=actor, content=content)
    await audit(db, actor.company_id, actor.id, "employee", None, "employee.import_previewed", after={"total_rows": preview.total_rows, "valid_rows": preview.valid_rows, "created": preview.created, "updated": preview.updated, "skipped": preview.skipped, "failed": preview.failed}, request=request, entity_label="Employee import preview", module="workforce")
    await db.commit()
    return preview


async def _upsert_from_preview_row(db: AsyncSession, *, actor: User, row: EmployeeImportRowPreview, request: Request | None = None) -> tuple[User, bool]:
    normalized = dict(row.normalized_data)
    existing = await _find_existing_employee(db, company_id=actor.company_id, employee_code=normalized.get("employee_code"), email=normalized.get("email"))
    if not existing:
        item = User(
            company_id=actor.company_id,
            role_id=uuid.UUID(normalized["role_id"]),
            name=str(normalized["name"]),
            email=str(normalized["email"]),
            phone=normalized.get("phone"),
            employee_code=normalized.get("employee_code"),
            designation_id=uuid.UUID(normalized["designation_id"]) if normalized.get("designation_id") else None,
            division_id=uuid.UUID(normalized["division_id"]) if normalized.get("division_id") else None,
            work_type=normalized.get("work_type"),
            joining_date=date.fromisoformat(normalized["joining_date"]) if isinstance(normalized.get("joining_date"), str) else normalized.get("joining_date"),
            employment_status=normalized.get("employment_status"),
            is_active=True if normalized.get("is_active") is None else bool(normalized.get("is_active")),
            hashed_password=hash_password(secrets.token_urlsafe(14)),
        )
        db.add(item)
        await db.flush()
        created = True
    else:
        item = existing
        created = False
        if normalized.get("role_id"):
            await _get_role(db, company_id=actor.company_id, role_id=uuid.UUID(normalized["role_id"]))
            item.role_id = uuid.UUID(normalized["role_id"])
        if normalized.get("designation_id"):
            await _get_active_company_record(db, Designation, company_id=actor.company_id, item_id=uuid.UUID(normalized["designation_id"]), label="Designation")
            item.designation_id = uuid.UUID(normalized["designation_id"])
        if normalized.get("division_id"):
            await _get_active_company_record(db, Division, company_id=actor.company_id, item_id=uuid.UUID(normalized["division_id"]), label="Division")
            item.division_id = uuid.UUID(normalized["division_id"])
        await _ensure_unique_employee_code(db, company_id=actor.company_id, employee_code=normalized.get("employee_code"), exclude_user_id=item.id)
        item.name = str(normalized["name"])
        item.email = str(normalized["email"])
        item.phone = normalized.get("phone")
        item.employee_code = normalized.get("employee_code")
        item.work_type = normalized.get("work_type")
        item.joining_date = date.fromisoformat(normalized["joining_date"]) if isinstance(normalized.get("joining_date"), str) else normalized.get("joining_date")
        item.employment_status = normalized.get("employment_status")
        if normalized.get("is_active") is not None:
            item.is_active = bool(normalized["is_active"])

    manager_id = uuid.UUID(normalized["manager_id"]) if normalized.get("manager_id") else None
    territory_id = uuid.UUID(normalized["territory_id"]) if normalized.get("territory_id") else None
    await set_primary_manager_assignment(db, actor=actor, target_user=item, manager_id=manager_id, effective_from=None, request=request)
    await set_primary_territory_assignment(db, actor=actor, target_user=item, territory_id=territory_id, effective_from=None, request=request)
    await audit(db, actor.company_id, actor.id, "employee", item.id, "employee.created" if created else "employee.updated", after={"employee_code": item.employee_code, "name": item.name, "email": item.email}, request=request, entity_label=item.name, module="workforce")
    await db.flush()
    return item, created


async def commit_employee_import(db: AsyncSession, *, actor: User, content: str, preview_token: str, request: Request | None = None) -> EmployeeImportCommitResponse:
    _verify_preview_token(actor=actor, content=content, token=preview_token)
    preview = await _preview_rows(db, actor=actor, content=content)
    row_results: list[EmployeeImportCommitResult] = []
    created = 0
    updated = 0
    skipped = 0
    failed = 0

    for row in preview.rows:
        if row.action == "skip":
            skipped += 1
            row_results.append(EmployeeImportCommitResult(row_number=row.row_number, action="skipped", warnings=row.warnings))
            continue
        if row.status == "invalid":
            failed += 1
            row_results.append(EmployeeImportCommitResult(row_number=row.row_number, action="failed", warnings=row.warnings, errors=row.errors))
            continue
        savepoint = await db.begin_nested()
        try:
            item, was_created = await _upsert_from_preview_row(db, actor=actor, row=row, request=request)
            await savepoint.commit()
            if was_created:
                created += 1
                row_results.append(EmployeeImportCommitResult(row_number=row.row_number, action="created", employee_id=item.id, employee_code=item.employee_code, name=item.name, warnings=row.warnings + ["Temporary password generated. Reset or share securely before first login."]))
            else:
                updated += 1
                row_results.append(EmployeeImportCommitResult(row_number=row.row_number, action="updated", employee_id=item.id, employee_code=item.employee_code, name=item.name, warnings=row.warnings))
        except Exception as exc:  # pragma: no cover - defensive
            await savepoint.rollback()
            failed += 1
            row_results.append(EmployeeImportCommitResult(row_number=row.row_number, action="failed", warnings=row.warnings, errors=[{"field": "row", "message": str(exc)}]))

    await audit(db, actor.company_id, actor.id, "employee", None, "employee.imported", after={"total_rows": preview.total_rows, "created": created, "updated": updated, "skipped": skipped, "failed": failed}, request=request, entity_label="Employee import", module="workforce")
    await db.commit()
    for row_result in row_results:
        if not row_result.employee_id:
            continue
        if row_result.action == "created":
            await _safe_notify(
                db,
                actor=actor,
                payload=NotificationCreate(
                    recipient_user_id=row_result.employee_id,
                    type="user_created",
                    title="Employee account created",
                    message=f"Your employee account was created from a workforce import for {row_result.name or 'your profile'}.",
                    severity="success",
                    entity_type="employee",
                    entity_id=row_result.employee_id,
                    action_url=f"/admin/users?tab=users&user_id={row_result.employee_id}",
                ),
            )
        elif row_result.action == "updated":
            await _safe_notify(
                db,
                actor=actor,
                payload=NotificationCreate(
                    recipient_user_id=row_result.employee_id,
                    type="user_security",
                    title="Employee profile updated",
                    message=f"Your employee profile details were updated from a workforce import for {row_result.name or 'your profile'}.",
                    severity="info",
                    entity_type="employee",
                    entity_id=row_result.employee_id,
                    action_url=f"/admin/users?tab=users&user_id={row_result.employee_id}",
                ),
            )
    return EmployeeImportCommitResponse(total_rows=preview.total_rows, created=created, updated=updated, skipped=skipped, failed=failed, warnings=[], row_results=row_results)


async def export_employees_csv(
    db: AsyncSession,
    *,
    actor: User,
    search: str | None,
    role_id: uuid.UUID | None,
    designation_id: uuid.UUID | None,
    division_id: uuid.UUID | None,
    manager_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    zone_id: uuid.UUID | None,
    region_id: uuid.UUID | None,
    work_type: str | None,
    employment_status: str | None,
    is_active: bool | None,
    request: Request | None = None,
) -> Response:
    scope_ids = await visible_user_ids(db, actor)
    stmt = select(User).where(User.company_id == actor.company_id, User.is_deleted.is_(False))
    if scope_ids is not None:
        stmt = stmt.where(User.id.in_(scope_ids))
    users = list((await db.scalars(stmt)).all())
    rows: list[dict[str, Any]] = []
    for user in users:
        employee = await _employee_read(db, user)
        if search and search.lower() not in " ".join(filter(None, [employee.employee_code, employee.name, employee.email, employee.phone or "", employee.role_name or "", employee.designation_name or "", employee.division_name or "", employee.manager_name or "", employee.territory_name or "", employee.zone_name or "", employee.region_name or ""])).lower():
            continue
        if role_id and employee.role_id != role_id:
            continue
        if designation_id and employee.designation_id != designation_id:
            continue
        if division_id and employee.division_id != division_id:
            continue
        if manager_id and employee.manager_id != manager_id:
            continue
        if territory_id and employee.territory_id != territory_id:
            continue
        if zone_id and employee.zone_id != zone_id:
            continue
        if region_id and employee.region_id != region_id:
            continue
        if work_type and employee.work_type != work_type:
            continue
        if employment_status and employee.employment_status != employment_status:
            continue
        if is_active is not None and employee.is_active is not is_active:
            continue
        manager_code = ""
        if employee.manager_id:
            manager = await db.get(User, employee.manager_id)
            manager_code = manager.employee_code if manager else ""
        rows.append(
            {
                "Employee Code": employee.employee_code or "",
                "Name": employee.name,
                "Email": employee.email,
                "Phone": employee.phone or "",
                "Role": employee.role_name or employee.role_code or "",
                "Designation": employee.designation_name or "",
                "Division": employee.division_name or "",
                "Manager Employee Code": manager_code or "",
                "Manager Name": employee.manager_name or "",
                "Territory": employee.territory_name or "",
                "Zone": employee.zone_name or "",
                "Region": employee.region_name or "",
                "Work Type": employee.work_type or "",
                "Joining Date": employee.joining_date.isoformat() if employee.joining_date else "",
                "Employment Status": employee.employment_status or "",
                "Account Status": "Active" if employee.is_active else "Inactive",
                "Created At": employee.created_at.isoformat(),
                "Updated At": employee.updated_at.isoformat(),
            }
        )
    await audit(db, actor.company_id, actor.id, "employee", None, "employee.exported", after={"row_count": len(rows)}, request=request, entity_label="Employee export", module="workforce")
    await db.commit()
    headers = list(rows[0].keys()) if rows else ["Employee Code", "Name", "Email"]
    return csv_response_with_headers("employees_export.csv", headers, rows, include_bom=True)
