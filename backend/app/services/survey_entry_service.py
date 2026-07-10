import uuid
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Product
from app.models.survey import EntryStatus, FieldType, SurveyEntry, SurveyEntryValue, SurveyTemplate, SurveyTemplateField
from app.models.user import RoleCode, User
from app.schemas.notification import NotificationCreate
from app.schemas.survey_entry import SurveyEntryCreate, SurveyEntryUpdate
from app.services.audit_service import audit
from app.services.master_upsert_service import upsert_masters_from_values
from app.services.notification_service import notification_service

REVIEW_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value, RoleCode.MANAGER.value}
ADMIN_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}


def _value_columns(field: SurveyTemplateField, value: Any) -> dict[str, Any]:
    if value is None:
        return {"value_text": None, "value_number": None, "value_json": None}
    if field.field_type in {FieldType.NUMBER, FieldType.CURRENCY}:
        try:
            return {"value_text": None, "value_number": Decimal(str(value)), "value_json": None}
        except InvalidOperation:
            raise HTTPException(422, f"{field.label} must be numeric")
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
    if status in {EntryStatus.APPROVED, EntryStatus.REJECTED}:
        raise HTTPException(403, "Entries must be reviewed after submission")
    if user.role.code == RoleCode.FIELD_STAFF.value and status not in {EntryStatus.DRAFT, EntryStatus.SUBMITTED}:
        raise HTTPException(403, "Invalid entry status")


async def create_entry(db: AsyncSession, user: User, data: SurveyEntryCreate) -> SurveyEntry:
    _assert_allowed_create_status(user, data.status)
    template, fields = await _template_fields(db, user.company_id, data.template_id)
    if template.product_id != data.product_id:
        raise HTTPException(422, "Template does not belong to product")
    field_by_key = {field.field_key: field for field in fields}
    value_map = {item.field_key: item.value for item in data.values}
    _assert_required(fields, value_map)
    links = await upsert_masters_from_values(db, user.company_id, data.product_id, fields, value_map)
    entry = SurveyEntry(company_id=user.company_id, product_id=data.product_id, template_id=data.template_id, submitted_by=user.id, status=data.status, gps_lat=data.gps_lat, gps_lng=data.gps_lng, **links)
    db.add(entry)
    await db.flush()
    for item in data.values:
        field = field_by_key.get(item.field_key)
        if field:
            db.add(SurveyEntryValue(survey_entry_id=entry.id, field_id=field.id, field_key=field.field_key, **_value_columns(field, item.value)))
    await audit(db, user.company_id, user.id, "survey_entry", entry.id, "create", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(entry)
    if entry.status == EntryStatus.SUBMITTED:
        await _notify_submission(db, actor=user, entry=entry)
    return entry


def can_edit(user: User, entry: SurveyEntry) -> bool:
    role = user.role.code
    if role in ADMIN_ROLES:
        return True
    return entry.submitted_by == user.id and entry.status in {EntryStatus.DRAFT, EntryStatus.REJECTED}


async def update_entry(db: AsyncSession, user: User, entry_id: uuid.UUID, data: SurveyEntryUpdate) -> SurveyEntry:
    entry = await db.get(SurveyEntry, entry_id)
    if not entry or entry.company_id != user.company_id or entry.is_deleted:
        raise HTTPException(404, "Entry not found")
    if entry.status == EntryStatus.APPROVED and user.role.code not in ADMIN_ROLES:
        raise HTTPException(403, "Approved entries are locked")
    if data.status in {EntryStatus.APPROVED, EntryStatus.REJECTED} and user.role.code not in REVIEW_ROLES:
        raise HTTPException(403, "Approval requires manager/admin")
    if not can_edit(user, entry) and data.values is not None:
        raise HTTPException(403, "Cannot edit this entry")
    _, fields = await _template_fields(db, user.company_id, entry.template_id)
    field_by_key = {field.field_key: field for field in fields}
    if data.values is not None:
        value_map = {item.field_key: item.value for item in data.values}
        _assert_required(fields, value_map)
        links = await upsert_masters_from_values(db, user.company_id, entry.product_id, fields, value_map)
        for key, value in links.items():
            setattr(entry, key, value)
        entry.values.clear()
        await db.flush()
        for item in data.values:
            field = field_by_key.get(item.field_key)
            if field:
                db.add(SurveyEntryValue(survey_entry_id=entry.id, field_id=field.id, field_key=field.field_key, **_value_columns(field, item.value)))
    for key, value in data.model_dump(exclude_unset=True, exclude={"values", "unlock_approved"}).items():
        setattr(entry, key, value)
    await audit(db, user.company_id, user.id, "survey_entry", entry.id, "update", after=data.model_dump(exclude_unset=True, mode="json"))
    await db.commit()
    await db.refresh(entry)
    return entry


async def change_status(db: AsyncSession, user: User, entry_id: uuid.UUID, status: EntryStatus, reason: str | None = None) -> SurveyEntry:
    entry = await db.get(SurveyEntry, entry_id)
    if not entry or entry.company_id != user.company_id or entry.is_deleted:
        raise HTTPException(404, "Entry not found")
    if status == EntryStatus.SUBMITTED and entry.submitted_by != user.id and user.role.code == RoleCode.FIELD_STAFF.value:
        raise HTTPException(403, "Cannot submit another user's entry")
    if status in {EntryStatus.APPROVED, EntryStatus.REJECTED} and user.role.code not in REVIEW_ROLES:
        raise HTTPException(403, "Approval requires manager/admin")
    entry.status = status
    entry.rejection_reason = reason
    await audit(db, user.company_id, user.id, "survey_entry", entry.id, status.value, after={"reason": reason})
    await db.commit()
    await db.refresh(entry)
    if status == EntryStatus.SUBMITTED:
        await _notify_submission(db, actor=user, entry=entry)
    elif status == EntryStatus.APPROVED:
        await _notify_creator(db, actor=user, entry=entry, title="Survey approved", message_builder=lambda product_name: f"Your RCPA survey for {product_name} was approved.", notification_type="survey_approved", severity="success")
    elif status == EntryStatus.REJECTED:
        await _notify_creator(db, actor=user, entry=entry, title="Survey rejected", message_builder=lambda product_name: f"Your RCPA survey for {product_name} was rejected. Reason: {reason or 'Needs correction'}.", notification_type="survey_rejected", severity="warning")
    return entry


async def _product_name(db: AsyncSession, product_id: uuid.UUID) -> str:
    product = await db.get(Product, product_id)
    return product.name if product else "selected product"


async def _notify_submission(db: AsyncSession, actor: User, entry: SurveyEntry) -> None:
    creator = await db.get(User, entry.submitted_by)
    if not creator:
        return
    product_name = await _product_name(db, entry.product_id)
    await notification_service.notify_managers_for_company(
        db,
        company_id=entry.company_id,
        subject_user=creator,
        payload_builder=lambda recipient: NotificationCreate(
            recipient_user_id=recipient.id,
            type="survey_submitted",
            title="Survey submitted",
            message=f"RCPA survey for {product_name} was submitted by {creator.name}.",
            severity="info",
            entity_type="survey_entry",
            entity_id=entry.id,
            action_url="/admin/survey-entries",
        ),
    )


async def _notify_creator(db: AsyncSession, actor: User, entry: SurveyEntry, *, title: str, message_builder, notification_type: str, severity: str) -> None:
    del actor
    creator = await db.get(User, entry.submitted_by)
    if not creator:
        return
    product_name = await _product_name(db, entry.product_id)
    await notification_service.notify_user(
        db,
        company_id=entry.company_id,
        recipient_user_id=creator.id,
        payload=NotificationCreate(
            recipient_user_id=creator.id,
            type=notification_type,
            title=title,
            message=message_builder(product_name),
            severity=severity,
            entity_type="survey_entry",
            entity_id=entry.id,
            action_url="/survey",
        ),
    )
