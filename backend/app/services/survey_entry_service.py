import uuid
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Product
from app.models.master_request import MasterRequest, MasterRequestLink, MasterRequestStatus, MasterRequestType
from app.models.survey import EntryStatus, FieldType, SurveyEntry, SurveyEntryValue, SurveyTemplate, SurveyTemplateField
from app.models.user import RoleCode, User
from app.schemas.notification import NotificationCreate
from app.schemas.survey_entry import SurveyEntryCreate, SurveyEntryUpdate
from app.services.audit_service import audit
from app.services.master_request_survey_support import (
    PENDING_MASTER_REQUEST_STATUSES,
    build_master_reference_value,
    infer_master_type_from_field_key,
    master_reference_payload,
    survey_field_master_type,
)
from app.services.master_upsert_service import upsert_masters_from_values
from app.services.notification_service import notification_service
from app.services.survey_entry_summary_service import next_entry_reference_code

ADMIN_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}
UTC = ZoneInfo("UTC")


def _value_columns(field: SurveyTemplateField, value: Any) -> dict[str, Any]:
    if value is None:
        return {"value_text": None, "value_number": None, "value_json": None}
    if field.field_type in {FieldType.NUMBER, FieldType.CURRENCY}:
        try:
            return {"value_text": None, "value_number": Decimal(str(value)), "value_json": None}
        except InvalidOperation as exc:
            raise HTTPException(422, f"{field.label} must be numeric") from exc
    if field.field_type in {FieldType.MULTI_SELECT, FieldType.GPS, FieldType.FILE} or isinstance(value, (dict, list)):
        return {"value_text": None, "value_number": None, "value_json": value}
    return {"value_text": str(value), "value_number": None, "value_json": None}


async def _template_fields(db: AsyncSession, company_id: uuid.UUID, template_id: uuid.UUID) -> tuple[SurveyTemplate, list[SurveyTemplateField]]:
    template = await db.scalar(select(SurveyTemplate).where(SurveyTemplate.id == template_id, SurveyTemplate.company_id == company_id, SurveyTemplate.is_deleted.is_(False)))
    if not template:
        raise HTTPException(404, "Template not found")
    fields = list(await db.scalars(select(SurveyTemplateField).where(SurveyTemplateField.template_id == template_id, SurveyTemplateField.is_active.is_(True)).order_by(SurveyTemplateField.sort_order)))
    return template, fields


def _assert_required(fields: list[SurveyTemplateField], values: dict[str, Any]) -> None:
    missing = [field.label for field in fields if field.required and values.get(field.field_key) in (None, "")]
    if missing:
        raise HTTPException(422, f"Required fields missing: {', '.join(missing)}")


def _assert_allowed_create_status(user: User, status: EntryStatus) -> None:
    if status == EntryStatus.ARCHIVED:
        raise HTTPException(403, "Entries cannot be created directly in archived status")
    if user.role.code == RoleCode.FIELD_STAFF.value and status not in {EntryStatus.DRAFT, EntryStatus.SUBMITTED}:
        raise HTTPException(403, "Invalid entry status")


def _field_master_type(field: SurveyTemplateField) -> MasterRequestType | None:
    return survey_field_master_type(field) or infer_master_type_from_field_key(field.field_key)


async def _validated_pending_requests(
    db: AsyncSession,
    *,
    user: User,
    fields: list[SurveyTemplateField],
    value_map: dict[str, Any],
) -> dict[str, dict[str, Any]]:
    candidates: dict[str, tuple[uuid.UUID, dict[str, Any], MasterRequestType]] = {}
    request_ids: set[uuid.UUID] = set()
    for field in fields:
        value = value_map.get(field.field_key)
        master_type = _field_master_type(field)
        payload = master_reference_payload(value, master_type)
        if not payload or payload.get("source") != "master_request":
            continue
        request_id_raw = str(payload.get("request_id") or "").strip()
        if not request_id_raw:
            raise HTTPException(422, f"{field.label} request reference is missing a request ID")
        try:
            request_id = uuid.UUID(request_id_raw)
        except ValueError as exc:
            raise HTTPException(422, f"{field.label} request reference is invalid") from exc
        if master_type is None:
            raise HTTPException(422, f"{field.label} does not support master requests")
        candidates[field.field_key] = (request_id, payload, master_type)
        request_ids.add(request_id)

    if not request_ids:
        return {}

    rows = list(
        (
            await db.scalars(
                select(MasterRequest).where(
                    MasterRequest.company_id == user.company_id,
                    MasterRequest.id.in_(request_ids),
                    MasterRequest.is_deleted.is_(False),
                )
            )
        ).all()
    )
    rows_by_id = {row.id: row for row in rows}

    resolved: dict[str, dict[str, Any]] = {}
    for field_key, (request_id, payload, master_type) in candidates.items():
        row = rows_by_id.get(request_id)
        if not row:
            raise HTTPException(422, "Selected master request could not be found")
        if MasterRequestType(row.master_type) != master_type:
            raise HTTPException(422, f"Selected request does not match the expected {master_type.value} type")
        status = row.status.value if isinstance(row.status, MasterRequestStatus) else str(row.status)
        if status not in PENDING_MASTER_REQUEST_STATUSES:
            raise HTTPException(422, f"{row.requested_name} is no longer pending review and cannot be selected")
        if user.role.code not in ADMIN_ROLES and row.requester_user_id != user.id:
            raise HTTPException(403, "You can only use your own pending master requests in a survey")
        resolved[field_key] = {
            "row": row,
            "payload": payload,
            "master_type": master_type,
            "display_value": str(payload.get("display_value") or row.requested_name),
            "request_status": status,
        }
    return resolved


def _prepared_value(field_key: str, original_value: Any, pending_requests: dict[str, dict[str, Any]]) -> Any:
    pending = pending_requests.get(field_key)
    if not pending:
        return original_value
    row = pending["row"]
    return build_master_reference_value(
        master_type=pending["master_type"],
        source="master_request",
        official_master_id=None,
        request_id=row.id,
        display_value=pending["display_value"],
        request_status=pending["request_status"],
    )


async def _sync_master_request_links(
    db: AsyncSession,
    *,
    user: User,
    entry: SurveyEntry,
    pending_requests: dict[str, dict[str, Any]],
) -> None:
    existing_links = list(
        (
            await db.scalars(
                select(MasterRequestLink).where(
                    MasterRequestLink.company_id == user.company_id,
                    MasterRequestLink.target_entity_type == "survey_entry",
                    MasterRequestLink.target_entity_id == entry.id,
                )
            )
        ).all()
    )
    existing_by_field: dict[str, list[MasterRequestLink]] = {}
    for link in existing_links:
        field_key = str((link.link_metadata or {}).get("field_key") or "").strip()
        if field_key:
            existing_by_field.setdefault(field_key, []).append(link)

    keep_ids: set[uuid.UUID] = set()
    for field_key, pending in pending_requests.items():
        row = pending["row"]
        master_type = pending["master_type"]
        matches = existing_by_field.get(field_key, [])
        link = next((item for item in matches if item.master_request_id == row.id), None)
        metadata = {
            "field_key": field_key,
            "master_type": master_type.value,
            "request_status": pending["request_status"],
        }
        if link is None:
            link = MasterRequestLink(
                company_id=user.company_id,
                master_request_id=row.id,
                link_type="temporary_reference",
                target_entity_type="survey_entry",
                target_entity_id=entry.id,
                target_label=entry.reference_code,
                link_metadata=metadata,
                created_by_user_id=user.id,
            )
            db.add(link)
            await db.flush()
        else:
            link.link_type = "temporary_reference"
            link.target_label = entry.reference_code
            link.link_metadata = metadata
            if not link.created_by_user_id:
                link.created_by_user_id = user.id
        keep_ids.add(link.id)
        for obsolete in matches:
            if obsolete.id != link.id and obsolete.link_type in {"temporary_reference", "rejected_reference"}:
                await db.delete(obsolete)

    for link in existing_links:
        if link.id not in keep_ids and link.link_type in {"temporary_reference", "rejected_reference"}:
            await db.delete(link)
    await db.flush()


async def create_entry(db: AsyncSession, user: User, data: SurveyEntryCreate) -> SurveyEntry:
    _assert_allowed_create_status(user, data.status)
    template, fields = await _template_fields(db, user.company_id, data.template_id)
    if template.product_id != data.product_id:
        raise HTTPException(422, "Template does not belong to product")
    field_by_key = {field.field_key: field for field in fields}
    value_map = {item.field_key: item.value for item in data.values}
    _assert_required(fields, value_map)
    pending_requests = await _validated_pending_requests(db, user=user, fields=fields, value_map=value_map)
    prepared_value_map = {field_key: _prepared_value(field_key, value, pending_requests) for field_key, value in value_map.items()}
    links = await upsert_masters_from_values(db, user.company_id, data.product_id, fields, prepared_value_map)
    now = datetime.now(tz=UTC)
    entry = SurveyEntry(
        company_id=user.company_id,
        reference_code=await next_entry_reference_code(db, user.company_id, now),
        product_id=data.product_id,
        template_id=data.template_id,
        created_by=user.id,
        submitted_by=user.id,
        status=data.status,
        gps_lat=data.gps_lat,
        gps_lng=data.gps_lng,
        submitted_at=now if data.status == EntryStatus.SUBMITTED else None,
        **links,
    )
    db.add(entry)
    await db.flush()
    for item in data.values:
        field = field_by_key.get(item.field_key)
        if field:
            stored_value = prepared_value_map.get(item.field_key, item.value)
            db.add(SurveyEntryValue(survey_entry_id=entry.id, field_id=field.id, field_key=field.field_key, **_value_columns(field, stored_value)))
    await db.flush()
    await _sync_master_request_links(db, user=user, entry=entry, pending_requests=pending_requests)
    await audit(db, user.company_id, user.id, "survey_entry", entry.id, "create", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(entry)
    if entry.status == EntryStatus.SUBMITTED:
        await _notify_submission(db, actor=user, entry=entry)
    return entry


def can_edit(user: User, entry: SurveyEntry) -> bool:
    if user.role.code in ADMIN_ROLES:
        return True
    return entry.submitted_by == user.id and entry.status == EntryStatus.DRAFT


async def update_entry(db: AsyncSession, user: User, entry_id: uuid.UUID, data: SurveyEntryUpdate) -> SurveyEntry:
    entry = await db.get(SurveyEntry, entry_id)
    if not entry or entry.company_id != user.company_id or entry.is_deleted:
        raise HTTPException(404, "Entry not found")
    if entry.status == EntryStatus.SUBMITTED and user.role.code not in ADMIN_ROLES:
        raise HTTPException(403, "Submitted entries are locked")
    if not can_edit(user, entry) and data.values is not None:
        raise HTTPException(403, "Cannot edit this entry")

    next_status = data.status
    if next_status is not None:
        if next_status == EntryStatus.ARCHIVED and user.role.code not in ADMIN_ROLES:
            raise HTTPException(403, "Only admins can archive entries")
        if next_status == EntryStatus.SUBMITTED and entry.submitted_by != user.id and user.role.code == RoleCode.FIELD_STAFF.value:
            raise HTTPException(403, "Cannot submit another user's entry")
        if next_status == EntryStatus.DRAFT and entry.status == EntryStatus.SUBMITTED and user.role.code not in ADMIN_ROLES:
            raise HTTPException(403, "Only admins can unlock submitted entries")

    _, fields = await _template_fields(db, user.company_id, entry.template_id)
    field_by_key = {field.field_key: field for field in fields}
    if data.values is not None:
        value_map = {item.field_key: item.value for item in data.values}
        _assert_required(fields, value_map)
        pending_requests = await _validated_pending_requests(db, user=user, fields=fields, value_map=value_map)
        prepared_value_map = {field_key: _prepared_value(field_key, value, pending_requests) for field_key, value in value_map.items()}
        links = await upsert_masters_from_values(db, user.company_id, entry.product_id, fields, prepared_value_map)
        for key, value in links.items():
            setattr(entry, key, value)
        entry.values.clear()
        await db.flush()
        for item in data.values:
            field = field_by_key.get(item.field_key)
            if field:
                stored_value = prepared_value_map.get(item.field_key, item.value)
                db.add(SurveyEntryValue(survey_entry_id=entry.id, field_id=field.id, field_key=field.field_key, **_value_columns(field, stored_value)))
        await db.flush()
        await _sync_master_request_links(db, user=user, entry=entry, pending_requests=pending_requests)

    payload = data.model_dump(exclude_unset=True, exclude={"values", "unlock_submitted"}, mode="json")
    for key, value in payload.items():
        setattr(entry, key, value)

    if next_status == EntryStatus.DRAFT:
        entry.archived_at = None
        entry.rejection_reason = None
    elif next_status == EntryStatus.SUBMITTED:
        entry.submitted_by = user.id
        entry.submitted_at = datetime.now(tz=UTC)
        entry.archived_at = None
    elif next_status == EntryStatus.ARCHIVED:
        entry.archived_at = datetime.now(tz=UTC)
        entry.rejection_reason = entry.rejection_reason or "Archived by administrator"

    await audit(db, user.company_id, user.id, "survey_entry", entry.id, "update", after=payload)
    await db.commit()
    await db.refresh(entry)
    if next_status == EntryStatus.SUBMITTED:
        await _notify_submission(db, actor=user, entry=entry)
    return entry


async def change_status(db: AsyncSession, user: User, entry_id: uuid.UUID, status: EntryStatus, reason: str | None = None) -> SurveyEntry:
    entry = await db.get(SurveyEntry, entry_id)
    if not entry or entry.company_id != user.company_id or entry.is_deleted:
        raise HTTPException(404, "Entry not found")
    if status == EntryStatus.SUBMITTED and entry.submitted_by != user.id and user.role.code == RoleCode.FIELD_STAFF.value:
        raise HTTPException(403, "Cannot submit another user's entry")
    if status == EntryStatus.ARCHIVED and user.role.code not in ADMIN_ROLES:
        raise HTTPException(403, "Only admins can archive entries")
    if status == EntryStatus.DRAFT and user.role.code not in ADMIN_ROLES:
        raise HTTPException(403, "Only admins can unlock submitted entries")
    entry.status = status
    if status == EntryStatus.SUBMITTED:
        entry.submitted_by = user.id
        entry.submitted_at = datetime.now(tz=UTC)
        entry.archived_at = None
    elif status == EntryStatus.ARCHIVED:
        entry.archived_at = datetime.now(tz=UTC)
    elif status == EntryStatus.DRAFT:
        entry.archived_at = None
    entry.rejection_reason = reason if status == EntryStatus.ARCHIVED else None
    await audit(db, user.company_id, user.id, "survey_entry", entry.id, status.value, after={"reason": reason})
    await db.commit()
    await db.refresh(entry)
    if status == EntryStatus.SUBMITTED:
        await _notify_submission(db, actor=user, entry=entry)
    return entry


async def _product_name(db: AsyncSession, product_id: uuid.UUID) -> str:
    product = await db.get(Product, product_id)
    return product.name if product else "selected product"


async def _notify_submission(db: AsyncSession, actor: User, entry: SurveyEntry) -> None:
    del actor
    creator = await db.get(User, entry.created_by or entry.submitted_by)
    if not creator:
        return
    product_name = await _product_name(db, entry.product_id)
    await notification_service.notify_user(
        db,
        company_id=entry.company_id,
        recipient_user_id=creator.id,
        payload=NotificationCreate(
            recipient_user_id=creator.id,
            type="survey_submitted",
            title="Survey submitted",
            message=f"Your RCPA survey for {product_name} was submitted successfully and is now read-only.",
            severity="success",
            entity_type="survey_entry",
            entity_id=entry.id,
            action_url="/survey",
        ),
    )
