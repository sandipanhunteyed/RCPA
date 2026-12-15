from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import utcnow
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.models.master import Competitor, Doctor, Hospital, Product, Retailer, Territory
from app.models.master_request import MasterRequest, MasterRequestComment, MasterRequestLink, MasterRequestStatus, MasterRequestType, MasterRequestValue
from app.models.survey import SurveyEntry, SurveyEntryValue
from app.models.user import Company, Role, RoleCode, User
from app.repositories.master_requests import master_request_repo
from app.schemas.beat import BeatCreate
from app.schemas.doctor_practice import DoctorPracticeLocationCreate
from app.schemas.master import CompetitorCreate, DoctorCreate, HospitalCreate, RetailerCreate, TerritoryCreate
from app.schemas.master_request import (
    DuplicateMatchRead,
    MasterRequestActionResult,
    MasterRequestCommentRead,
    MasterRequestCreate,
    MasterRequestDetailRead,
    MasterRequestDuplicateCheck,
    MasterRequestDuplicateCheckRead,
    MasterRequestLinkRead,
    MasterRequestMergePayload,
    MasterRequestPage,
    MasterRequestRejectPayload,
    MasterRequestReturnPayload,
    MasterRequestStartReview,
    MasterRequestSummaryRead,
    MasterRequestUpdate,
    MasterRequestValueRead,
)
from app.schemas.notification import NotificationCreate
from app.services import geo_service
from app.services.audit_service import audit
from app.services.master_csv_service import next_doctor_code, normalize_indian_phone, normalize_pincode
from app.services.master_request_survey_support import FK_ATTR_BY_MASTER_TYPE, build_master_reference_value, master_reference_payload
from app.services.master_upsert_service import normalize_name
from app.services.notification_service import notification_service
from app.services.organization_service import visible_user_ids

MASTER_REQUEST_PERMISSION_CODES = [
    "master_requests.create",
    "master_requests.view_own",
    "master_requests.edit_own",
    "master_requests.submit",
    "master_requests.cancel",
    "master_requests.view_team",
    "master_requests.recommend",
    "master_requests.review",
    "master_requests.approve",
    "master_requests.reject",
    "master_requests.merge",
    "master_requests.assign_reviewer",
]

TRANSITIONS = {
    MasterRequestStatus.DRAFT: {MasterRequestStatus.SUBMITTED, MasterRequestStatus.CANCELLED},
    MasterRequestStatus.SUBMITTED: {MasterRequestStatus.UNDER_REVIEW, MasterRequestStatus.CANCELLED},
    MasterRequestStatus.UNDER_REVIEW: {MasterRequestStatus.RETURNED, MasterRequestStatus.REJECTED, MasterRequestStatus.APPROVED, MasterRequestStatus.MERGED},
    MasterRequestStatus.RETURNED: {MasterRequestStatus.SUBMITTED, MasterRequestStatus.CANCELLED},
    MasterRequestStatus.APPROVED: set(),
    MasterRequestStatus.REJECTED: set(),
    MasterRequestStatus.MERGED: set(),
    MasterRequestStatus.CANCELLED: set(),
}

MASTER_VALUE_ORDER = {
    MasterRequestType.DOCTOR: ["name", "phone", "registration_number", "territory_id", "hospital_id", "speciality_id", "degree_id", "doctor_code", "alternate_phone", "email", "clinic", "address", "city", "district", "state", "pincode"],
    MasterRequestType.RETAILER: ["name", "phone", "gst", "territory_id", "retailer_code", "contact_person", "email", "address", "pincode", "drug_license"],
    MasterRequestType.HOSPITAL: ["name", "phone", "territory_id", "hospital_code", "hospital_type", "ownership", "alternate_phone", "email", "address", "departments"],
    MasterRequestType.COMPETITOR: ["name", "product_id", "brand", "company_master_id", "competitor_code", "pack", "strength", "category", "mrp", "ptr", "pts"],
    MasterRequestType.TERRITORY: ["name", "area", "pincode", "zone_id", "region_id", "beat", "city", "district", "state"],
    MasterRequestType.RETAILER_LOCATION_UPDATE: ["retailer_id", "retailer_name", "latitude", "longitude", "location_accuracy_meters", "location_source"],
    MasterRequestType.BEAT: ["name", "territory_id", "code", "description"],
    MasterRequestType.PRACTICE_LOCATION: [
        "doctor_id",
        "location_type",
        "clinic_name",
        "hospital_id",
        "retailer_id",
        "address",
        "territory_id",
        "pincode",
        "city",
        "district",
        "state",
        "contact_number",
        "appointment_required",
        "consultation_fee",
    ],
}

DISPLAY_LABELS = {
    "name": "Name",
    "phone": "Phone",
    "registration_number": "Registration Number",
    "territory_id": "Territory",
    "hospital_id": "Hospital",
    "speciality_id": "Speciality",
    "degree_id": "Degree",
    "doctor_code": "Doctor Code",
    "alternate_phone": "Alternate Phone",
    "email": "Email",
    "clinic": "Clinic",
    "address": "Address",
    "city": "City",
    "district": "District",
    "state": "State",
    "pincode": "Pincode",
    "gst": "GST",
    "retailer_code": "Retailer Code",
    "contact_person": "Contact Person",
    "drug_license": "Drug License",
    "hospital_code": "Hospital Code",
    "hospital_type": "Hospital Type",
    "ownership": "Ownership",
    "departments": "Departments",
    "product_id": "Product",
    "brand": "Brand",
    "company_master_id": "Company",
    "competitor_code": "Competitor Code",
    "pack": "Pack",
    "strength": "Strength",
    "category": "Category",
    "mrp": "MRP",
    "ptr": "PTR",
    "pts": "PTS",
    "area": "Area",
    "zone_id": "Zone",
    "region_id": "Region",
    "beat": "Beat",
    "retailer_id": "Retailer",
    "retailer_name": "Retailer",
    "latitude": "Latitude",
    "longitude": "Longitude",
    "location_accuracy_meters": "GPS Accuracy (meters)",
    "location_source": "Location Source",
    "code": "Code",
    "description": "Description",
    "doctor_id": "Doctor",
    "location_type": "Location Type",
    "clinic_name": "Clinic / Location Name",
    "contact_number": "Contact Number",
    "appointment_required": "Appointment Required",
    "consultation_fee": "Consultation Fee",
}


def _permissions(actor: User) -> set[str]:
    if actor.role.code == RoleCode.SUPER_ADMIN.value:
        return set(MASTER_REQUEST_PERMISSION_CODES)
    return {permission.code for permission in actor.role.permissions}


def _has_permission(actor: User, *codes: str) -> bool:
    if actor.role.code == RoleCode.SUPER_ADMIN.value:
        return True
    perms = _permissions(actor)
    return any(code in perms for code in codes)


def _require_permission(actor: User, *codes: str) -> None:
    if not _has_permission(actor, *codes):
        raise HTTPException(403, "Insufficient permissions")


def _request_status(row: MasterRequest) -> MasterRequestStatus:
    return row.status if isinstance(row.status, MasterRequestStatus) else MasterRequestStatus(str(row.status))


def _transition(row: MasterRequest, target: MasterRequestStatus) -> None:
    current = _request_status(row)
    if target not in TRANSITIONS[current]:
        raise HTTPException(422, f"Cannot move a request from {current.value} to {target.value}")
    row.status = target.value


def _string(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _decimal(value: Any) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        amount = Decimal(str(value).strip())
    except Exception as exc:
        raise HTTPException(422, f"Invalid decimal value: {value}") from exc
    if amount < 0:
        raise HTTPException(422, "Decimal values cannot be negative")
    return amount


def _json_safe(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(key): _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_safe(item) for item in value]
    return value


def _row_visible_in_company(row: Any, company_id: uuid.UUID) -> bool:
    if row is None:
        return False
    row_company_id = getattr(row, "company_id", None)
    if row_company_id is not None and row_company_id != company_id:
        return False
    if getattr(row, "is_deleted", False):
        return False
    return True


async def _resolve_linked_row(db: AsyncSession, model: type, company_id: uuid.UUID, value: Any, *, code_field: str | None = None) -> Any | None:
    if value in (None, ""):
        return None
    if isinstance(value, uuid.UUID):
        row = await db.get(model, value)
        return row if _row_visible_in_company(row, company_id) else None
    text = str(value).strip()
    try:
        as_uuid = uuid.UUID(text)
    except Exception:
        as_uuid = None
    if as_uuid:
        row = await db.get(model, as_uuid)
        return row if _row_visible_in_company(row, company_id) else None
    if code_field and hasattr(model, code_field):
        filters = [getattr(model, code_field) == text]
        if hasattr(model, "company_id"):
            filters.insert(0, model.company_id == company_id)
        if hasattr(model, "is_deleted"):
            filters.append(model.is_deleted.is_(False))
        row = await db.scalar(select(model).where(*filters))
        if row:
            return row
    lowered = normalize_name(text)
    candidate_attrs = [attr for attr in ("name", "area") if hasattr(model, attr)]
    if not candidate_attrs:
        return None
    filters = []
    if hasattr(model, "company_id"):
        filters.append(model.company_id == company_id)
    if hasattr(model, "is_deleted"):
        filters.append(model.is_deleted.is_(False))
    rows = list((await db.scalars(select(model).where(*filters))).all())
    matches = [row for row in rows if _row_visible_in_company(row, company_id) and any(normalize_name(getattr(row, attr, None)) == lowered for attr in candidate_attrs)]
    if len(matches) > 1:
        raise HTTPException(409, f"Ambiguous relation value: {text}")
    return matches[0] if matches else None


async def _normalize_values(company_id: uuid.UUID, master_type: MasterRequestType, values: dict[str, Any]) -> dict[str, Any]:
    payload = dict(values or {})
    normalized: dict[str, Any] = {}
    for field in MASTER_VALUE_ORDER[master_type]:
        raw = payload.get(field)
        if field in {"phone", "alternate_phone"}:
            try:
                normalized[field] = normalize_indian_phone(raw) if raw not in (None, "") else None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        elif field == "pincode":
            try:
                normalized[field] = normalize_pincode(raw) if raw not in (None, "") else None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        elif field in {"mrp", "ptr", "pts", "consultation_fee"}:
            normalized[field] = _decimal(raw)
        elif field == "appointment_required":
            normalized[field] = bool(raw) if raw not in (None, "") else False
        elif field == "latitude":
            try:
                normalized[field] = geo_service.validate_latitude(raw) if raw not in (None, "") else None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        elif field == "longitude":
            try:
                normalized[field] = geo_service.validate_longitude(raw) if raw not in (None, "") else None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        elif field == "location_accuracy_meters":
            try:
                normalized[field] = geo_service.validate_accuracy_meters(raw) if raw not in (None, "") else None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        elif field == "location_source":
            try:
                normalized[field] = geo_service.validate_location_source(raw) if raw not in (None, "") else None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        else:
            normalized[field] = _string(raw) if not field.endswith("_id") else raw
    if master_type == MasterRequestType.DOCTOR and not normalized.get("name"):
        raise HTTPException(422, "Doctor name is required")
    if master_type == MasterRequestType.RETAILER and not normalized.get("name"):
        raise HTTPException(422, "Retailer name is required")
    if master_type == MasterRequestType.HOSPITAL and not normalized.get("name"):
        raise HTTPException(422, "Hospital / Clinic name is required")
    if master_type == MasterRequestType.COMPETITOR and not normalized.get("name"):
        raise HTTPException(422, "Competitor name is required")
    if master_type == MasterRequestType.TERRITORY and not normalized.get("name") and not normalized.get("area"):
        raise HTTPException(422, "Territory name or area is required")
    if master_type == MasterRequestType.RETAILER_LOCATION_UPDATE:
        if not normalized.get("retailer_id"):
            raise HTTPException(422, "retailer_id is required")
        if normalized.get("latitude") is None or normalized.get("longitude") is None:
            raise HTTPException(422, "latitude and longitude are required")
        if not normalized.get("location_source"):
            raise HTTPException(422, "location_source is required")
    if master_type == MasterRequestType.BEAT and not normalized.get("name"):
        raise HTTPException(422, "Beat name is required")
    if master_type == MasterRequestType.PRACTICE_LOCATION and not normalized.get("doctor_id"):
        raise HTTPException(422, "doctor_id is required")
    return normalized


async def _validate_relation_inputs(db: AsyncSession, company_id: uuid.UUID, master_type: MasterRequestType, values: dict[str, Any]) -> dict[str, Any]:
    normalized = await _normalize_values(company_id, master_type, values)
    resolved: dict[str, Any] = dict(normalized)
    if master_type == MasterRequestType.DOCTOR:
        from app.models.master import Degree, Speciality

        relation_specs = [
            ("territory_id", Territory, "name"),
            ("hospital_id", Hospital, "hospital_code"),
            ("speciality_id", Speciality, "code"),
            ("degree_id", Degree, "code"),
        ]
        for field, model, code_field in relation_specs:
            linked = await _resolve_linked_row(db, model, company_id, normalized.get(field), code_field=code_field)
            if normalized.get(field) and not linked:
                raise HTTPException(422, f"Invalid relation for {field}")
            resolved[field] = linked.id if linked else None
    elif master_type == MasterRequestType.RETAILER:
        linked = await _resolve_linked_row(db, Territory, company_id, normalized.get("territory_id"), code_field="name")
        if normalized.get("territory_id") and not linked:
            raise HTTPException(422, "Invalid territory")
        resolved["territory_id"] = linked.id if linked else None
    elif master_type == MasterRequestType.HOSPITAL:
        linked = await _resolve_linked_row(db, Territory, company_id, normalized.get("territory_id"), code_field="name")
        if normalized.get("territory_id") and not linked:
            raise HTTPException(422, "Invalid territory")
        resolved["territory_id"] = linked.id if linked else None
    elif master_type == MasterRequestType.COMPETITOR:
        company_row = await _resolve_linked_row(db, Company, company_id, normalized.get("company_master_id"), code_field="code")
        product_row = await _resolve_linked_row(db, Product, company_id, normalized.get("product_id"), code_field="sku")
        if normalized.get("company_master_id") and not company_row:
            raise HTTPException(422, "Invalid company")
        if normalized.get("product_id") and not product_row:
            raise HTTPException(422, "Invalid product")
        resolved["company_master_id"] = company_row.id if company_row else None
        resolved["product_id"] = product_row.id if product_row else None
    elif master_type == MasterRequestType.TERRITORY:
        from app.models.workforce import Region, Zone

        zone_row = await _resolve_linked_row(db, Zone, company_id, normalized.get("zone_id"), code_field="code")
        region_row = await _resolve_linked_row(db, Region, company_id, normalized.get("region_id"), code_field="code")
        if normalized.get("zone_id") and not zone_row:
            raise HTTPException(422, "Invalid zone")
        if normalized.get("region_id") and not region_row:
            raise HTTPException(422, "Invalid region")
        resolved["zone_id"] = zone_row.id if zone_row else None
        resolved["region_id"] = region_row.id if region_row else None
    elif master_type == MasterRequestType.RETAILER_LOCATION_UPDATE:
        retailer = await _resolve_linked_row(db, Retailer, company_id, normalized.get("retailer_id"))
        if not retailer:
            raise HTTPException(404, "Retailer not found for this company")
        resolved["retailer_id"] = retailer.id
        resolved["retailer_name"] = retailer.name
    elif master_type == MasterRequestType.BEAT:
        territory = await _resolve_linked_row(db, Territory, company_id, normalized.get("territory_id"), code_field="name")
        if not territory:
            raise HTTPException(422, "A valid territory is required for a beat request")
        resolved["territory_id"] = territory.id
    elif master_type == MasterRequestType.PRACTICE_LOCATION:
        doctor = await _resolve_linked_row(db, Doctor, company_id, normalized.get("doctor_id"))
        if not doctor:
            raise HTTPException(404, "Doctor not found for this company")
        resolved["doctor_id"] = doctor.id
        hospital = await _resolve_linked_row(db, Hospital, company_id, normalized.get("hospital_id"), code_field="hospital_code")
        if normalized.get("hospital_id") and not hospital:
            raise HTTPException(422, "Invalid hospital")
        resolved["hospital_id"] = hospital.id if hospital else None
        retailer = await _resolve_linked_row(db, Retailer, company_id, normalized.get("retailer_id"))
        if normalized.get("retailer_id") and not retailer:
            raise HTTPException(422, "Invalid retailer")
        resolved["retailer_id"] = retailer.id if retailer else None
        territory = await _resolve_linked_row(db, Territory, company_id, normalized.get("territory_id"), code_field="name")
        if normalized.get("territory_id") and not territory:
            raise HTTPException(422, "Invalid territory")
        resolved["territory_id"] = territory.id if territory else None
    return resolved


def _requested_name(master_type: MasterRequestType, values: dict[str, Any]) -> str:
    if master_type == MasterRequestType.TERRITORY:
        return _string(values.get("name")) or _string(values.get("area")) or "Untitled territory request"
    if master_type == MasterRequestType.RETAILER_LOCATION_UPDATE:
        return f"Location update: {_string(values.get('retailer_name')) or 'Retailer'}"
    if master_type == MasterRequestType.PRACTICE_LOCATION:
        return _string(values.get("clinic_name")) or f"Practice location ({_string(values.get('location_type')) or 'clinic'})"
    return _string(values.get("name")) or "Untitled request"


def _values_map(row: MasterRequest) -> dict[str, Any]:
    mapped: dict[str, Any] = {}
    for item in row.values:
        mapped[item.field_key] = item.value_json if item.value_json is not None else item.value_text
    return mapped


def _value_read(row: MasterRequestValue) -> MasterRequestValueRead:
    return MasterRequestValueRead(
        id=row.id,
        field_key=row.field_key,
        field_label=row.field_label,
        value_text=row.value_text,
        value_json=row.value_json,
        sort_order=row.sort_order,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _comment_read(row: MasterRequestComment) -> MasterRequestCommentRead:
    return MasterRequestCommentRead(
        id=row.id,
        author_user_id=row.author_user_id,
        author_name=row.author.name if row.author else "Unknown user",
        body=row.body,
        is_internal=row.is_internal,
        status_marker=row.status_marker,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _link_read(row: MasterRequestLink) -> MasterRequestLinkRead:
    return MasterRequestLinkRead(
        id=row.id,
        link_type=row.link_type,
        target_entity_type=row.target_entity_type,
        target_entity_id=row.target_entity_id,
        target_label=row.target_label,
        link_metadata=row.link_metadata or {},
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _summary(row: MasterRequest) -> MasterRequestSummaryRead:
    return MasterRequestSummaryRead(
        id=row.id,
        company_id=row.company_id,
        requester_user_id=row.requester_user_id,
        requester_name=row.requester.name if row.requester else "Unknown user",
        reviewer_user_id=row.reviewer_user_id,
        reviewer_name=row.reviewer.name if row.reviewer else None,
        master_type=MasterRequestType(row.master_type),
        status=MasterRequestStatus(row.status),
        requested_name=row.requested_name,
        description=row.description,
        duplicate_snapshot=row.duplicate_snapshot or {},
        created_master_type=row.created_master_type,
        created_master_id=row.created_master_id,
        submitted_at=row.submitted_at,
        reviewed_at=row.reviewed_at,
        resolved_at=row.resolved_at,
        cancelled_at=row.cancelled_at,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _detail(row: MasterRequest, duplicate_matches: list[DuplicateMatchRead] | None = None) -> MasterRequestDetailRead:
    payload = _summary(row).model_dump()
    payload["values"] = [_value_read(item) for item in row.values]
    payload["comments"] = [_comment_read(item) for item in row.comments]
    payload["links"] = [_link_read(item) for item in row.links]
    payload["duplicate_matches"] = duplicate_matches or []
    return MasterRequestDetailRead(**payload)


async def _replace_values(db: AsyncSession, row: MasterRequest, values: dict[str, Any]) -> None:
    for existing in list(row.values):
        await db.delete(existing)
    await db.flush()
    order = MASTER_VALUE_ORDER[MasterRequestType(row.master_type)]
    extra_keys = [key for key in values if key not in order]
    for index, field_key in enumerate(order + sorted(extra_keys)):
        value = values.get(field_key)
        if value is None:
            continue
        row.values.append(
            MasterRequestValue(
                company_id=row.company_id,
                field_key=field_key,
                field_label=DISPLAY_LABELS.get(field_key, field_key.replace("_", " ").title()),
                value_text=value if isinstance(value, str) else None,
                value_json=_json_safe(value) if not isinstance(value, str) else None,
                sort_order=index,
            )
        )
    await db.flush()


async def _add_comment(db: AsyncSession, row: MasterRequest, actor: User, body: str, *, is_internal: bool = False, status_marker: str | None = None) -> None:
    row.comments.append(
        MasterRequestComment(
            company_id=row.company_id,
            author_user_id=actor.id,
            body=body,
            is_internal=is_internal,
            status_marker=status_marker,
        )
    )
    await db.flush()


async def _add_link(
    db: AsyncSession,
    row: MasterRequest,
    actor: User,
    *,
    link_type: str,
    target_entity_type: str,
    target_entity_id: uuid.UUID | None,
    target_label: str | None,
    link_metadata: dict[str, Any] | None = None,
) -> None:
    next_metadata = link_metadata or {}
    existing = next(
        (
            item
            for item in row.links
            if item.target_entity_type == target_entity_type
            and item.target_entity_id == target_entity_id
            and item.target_label == target_label
            and item.link_type == link_type
        ),
        None,
    )
    if existing is None:
        row.links.append(
            MasterRequestLink(
                company_id=row.company_id,
                link_type=link_type,
                target_entity_type=target_entity_type,
                target_entity_id=target_entity_id,
                target_label=target_label,
                link_metadata=next_metadata,
                created_by_user_id=actor.id,
            )
        )
    else:
        existing.link_metadata = next_metadata
        if not existing.created_by_user_id:
            existing.created_by_user_id = actor.id
    await db.flush()


async def _notify_admins(db: AsyncSession, *, company_id: uuid.UUID, row: MasterRequest) -> None:
    admins = list(
        (
            await db.scalars(
                select(User)
                .join(Role, User.role_id == Role.id)
                .where(
                    User.company_id == company_id,
                    User.is_deleted.is_(False),
                    User.is_active.is_(True),
                    Role.code.in_([RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value]),
                )
            )
        ).all()
    )
    for admin in admins:
        notification = await notification_service.create_notification(
            db,
            company_id=company_id,
            payload=NotificationCreate(
                recipient_user_id=admin.id,
                type="master_request_submitted",
                title="Master request submitted",
                message=f"{row.requested_name} was submitted for {row.master_type} review.",
                severity="info",
                entity_type="master_request",
                entity_id=row.id,
                action_url=f"/admin/master-requests/{row.id}",
            ),
        )
        await notification_service.enqueue_channels(db, company_id=company_id, notification=notification, user_id=admin.id)


async def _notify_requester(db: AsyncSession, *, row: MasterRequest, event_type: str, title: str, message: str) -> None:
    notification = await notification_service.create_notification(
        db,
        company_id=row.company_id,
        payload=NotificationCreate(
            recipient_user_id=row.requester_user_id,
            type=event_type,
            title=title,
            message=message,
            severity="info",
            entity_type="master_request",
            entity_id=row.id,
            action_url=f"/master-requests/{row.id}",
        ),
    )
    await notification_service.enqueue_channels(db, company_id=row.company_id, notification=notification, user_id=row.requester_user_id)


async def _requester_scope_ids(db: AsyncSession, actor: User) -> set[uuid.UUID] | None:
    if actor.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}:
        return None
    if actor.role.code == RoleCode.MANAGER.value and _has_permission(actor, "master_requests.view_team"):
        return await visible_user_ids(db, actor)
    return {actor.id}


async def _ensure_visible(db: AsyncSession, actor: User, row: MasterRequest) -> None:
    if row.company_id != actor.company_id or row.is_deleted:
        raise HTTPException(404, "Master request not found")
    if actor.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}:
        return
    if row.requester_user_id == actor.id:
        return
    if actor.role.code == RoleCode.MANAGER.value and _has_permission(actor, "master_requests.view_team"):
        scope = await visible_user_ids(db, actor)
        if scope is None or row.requester_user_id in scope:
            return
    raise HTTPException(403, "Insufficient permissions")


async def _official_duplicates(db: AsyncSession, *, company_id: uuid.UUID, master_type: MasterRequestType, values: dict[str, Any]) -> list[DuplicateMatchRead]:
    matches: list[DuplicateMatchRead] = []
    if master_type == MasterRequestType.DOCTOR:
        if values.get("phone"):
            rows = list((await db.scalars(select(Doctor).where(Doctor.company_id == company_id, Doctor.phone == values["phone"], Doctor.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="doctor", entity_id=row.id, label=row.name, reason="Matching phone", score=90) for row in rows])
        if values.get("registration_number"):
            rows = list((await db.scalars(select(Doctor).where(Doctor.company_id == company_id, Doctor.registration_number == values["registration_number"], Doctor.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="doctor", entity_id=row.id, label=row.name, reason="Matching registration number", score=95) for row in rows])
        if values.get("name"):
            rows = list((await db.scalars(select(Doctor).where(Doctor.company_id == company_id, Doctor.normalized_name == normalize_name(values["name"]), Doctor.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="doctor", entity_id=row.id, label=row.name, reason="Matching normalized name", score=80) for row in rows])
    elif master_type == MasterRequestType.RETAILER:
        if values.get("phone"):
            rows = list((await db.scalars(select(Retailer).where(Retailer.company_id == company_id, Retailer.phone == values["phone"], Retailer.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="retailer", entity_id=row.id, label=row.name, reason="Matching phone", score=90) for row in rows])
        if values.get("gst"):
            rows = list((await db.scalars(select(Retailer).where(Retailer.company_id == company_id, Retailer.gst == values["gst"], Retailer.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="retailer", entity_id=row.id, label=row.name, reason="Matching GST", score=95) for row in rows])
        if values.get("name"):
            rows = list((await db.scalars(select(Retailer).where(Retailer.company_id == company_id, Retailer.normalized_name == normalize_name(values["name"]), Retailer.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="retailer", entity_id=row.id, label=row.name, reason="Matching normalized name", score=80) for row in rows])
    elif master_type == MasterRequestType.HOSPITAL:
        if values.get("phone"):
            rows = list((await db.scalars(select(Hospital).where(Hospital.company_id == company_id, Hospital.phone == values["phone"], Hospital.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="hospital", entity_id=row.id, label=row.name, reason="Matching phone", score=90) for row in rows])
        if values.get("name"):
            rows = list((await db.scalars(select(Hospital).where(Hospital.company_id == company_id, Hospital.normalized_name == normalize_name(values["name"]), Hospital.is_deleted.is_(False)))).all())
            matches.extend([DuplicateMatchRead(source="official_master", entity_type="hospital", entity_id=row.id, label=row.name, reason="Matching normalized name", score=80) for row in rows])
    elif master_type == MasterRequestType.COMPETITOR:
        stmt = select(Competitor).where(Competitor.company_id == company_id, Competitor.is_deleted.is_(False))
        if values.get("name"):
            stmt = stmt.where(Competitor.name.ilike(values["name"]))
        if values.get("product_id"):
            stmt = stmt.where(Competitor.product_id == values["product_id"])
        if values.get("brand"):
            stmt = stmt.where(Competitor.brand.ilike(values["brand"]))
        rows = list((await db.scalars(stmt)).all())
        matches.extend([DuplicateMatchRead(source="official_master", entity_type="competitor", entity_id=row.id, label=row.name, reason="Matching competitor identity", score=85) for row in rows])
    elif master_type == MasterRequestType.TERRITORY:
        stmt = select(Territory).where(Territory.company_id == company_id, Territory.is_deleted.is_(False))
        if values.get("pincode"):
            stmt = stmt.where(Territory.pincode == values["pincode"])
        if values.get("area"):
            stmt = stmt.where(Territory.area.ilike(values["area"]))
        rows = list((await db.scalars(stmt)).all())
        matches.extend([DuplicateMatchRead(source="official_master", entity_type="territory", entity_id=row.id, label=row.name, reason="Matching pincode and area", score=90) for row in rows])
    elif master_type == MasterRequestType.BEAT:
        if values.get("name") and values.get("territory_id"):
            rows = list(
                (
                    await db.scalars(
                        select(Beat).where(Beat.company_id == company_id, Beat.territory_id == values["territory_id"], Beat.is_deleted.is_(False))
                    )
                ).all()
            )
            target = normalize_name(values["name"])
            matches.extend(
                DuplicateMatchRead(source="official_master", entity_type="beat", entity_id=row.id, label=row.name, reason="Matching name within territory", score=90)
                for row in rows
                if normalize_name(row.name) == target
            )
    elif master_type == MasterRequestType.PRACTICE_LOCATION:
        if values.get("doctor_id") and values.get("clinic_name"):
            rows = list(
                (
                    await db.scalars(
                        select(DoctorPracticeLocation).where(
                            DoctorPracticeLocation.company_id == company_id,
                            DoctorPracticeLocation.doctor_id == values["doctor_id"],
                            DoctorPracticeLocation.is_deleted.is_(False),
                        )
                    )
                ).all()
            )
            target = normalize_name(values["clinic_name"])
            matches.extend(
                DuplicateMatchRead(source="official_master", entity_type="practice_location", entity_id=row.id, label=row.clinic_name or "Practice location", reason="Matching location name for this doctor", score=90)
                for row in rows
                if row.clinic_name and normalize_name(row.clinic_name) == target
            )
    unique: dict[tuple[str, uuid.UUID | None, str], DuplicateMatchRead] = {}
    for match in matches:
        unique[(match.entity_type, match.entity_id, match.reason)] = match
    return list(unique.values())


async def _pending_duplicates(
    db: AsyncSession,
    *,
    company_id: uuid.UUID,
    master_type: MasterRequestType,
    values: dict[str, Any],
    exclude_request_id: uuid.UUID | None = None,
) -> list[DuplicateMatchRead]:
    rows = await master_request_repo.list_pending_for_duplicate_check(db, company_id=company_id, master_type=master_type, exclude_request_id=exclude_request_id)
    matches: list[DuplicateMatchRead] = []
    target_name = normalize_name(_requested_name(master_type, values))
    for row in rows:
        row_values = _values_map(row)
        if normalize_name(row.requested_name) == target_name:
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request name", score=70))
            continue
        if master_type == MasterRequestType.DOCTOR and values.get("phone") and row_values.get("phone") == values.get("phone"):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request phone", score=85))
        elif master_type == MasterRequestType.RETAILER and values.get("gst") and row_values.get("gst") == values.get("gst"):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request GST", score=85))
        elif master_type == MasterRequestType.HOSPITAL and values.get("phone") and row_values.get("phone") == values.get("phone"):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request phone", score=85))
        elif master_type == MasterRequestType.COMPETITOR and values.get("product_id") and row_values.get("product_id") == values.get("product_id") and normalize_name(row_values.get("name")) == normalize_name(values.get("name")):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request competitor", score=85))
        elif master_type == MasterRequestType.TERRITORY and values.get("pincode") and row_values.get("pincode") == values.get("pincode") and normalize_name(row_values.get("area")) == normalize_name(values.get("area")):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request territory", score=85))
        elif master_type == MasterRequestType.BEAT and values.get("territory_id") and row_values.get("territory_id") == str(values.get("territory_id")):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request beat in this territory", score=85))
        elif master_type == MasterRequestType.PRACTICE_LOCATION and values.get("doctor_id") and str(row_values.get("doctor_id")) == str(values.get("doctor_id")):
            matches.append(DuplicateMatchRead(source="pending_request", entity_type="master_request", entity_id=row.id, label=row.requested_name, reason="Matching pending request for this doctor", score=80))
    return matches


async def duplicate_check(db: AsyncSession, *, actor: User, data: MasterRequestDuplicateCheck) -> MasterRequestDuplicateCheckRead:
    _require_permission(actor, "master_requests.create", "master_requests.review", "master_requests.view_team")
    normalized = await _validate_relation_inputs(db, actor.company_id, data.master_type, data.values)
    requested_name = _requested_name(data.master_type, normalized)
    matches = await _official_duplicates(db, company_id=actor.company_id, master_type=data.master_type, values=normalized)
    matches.extend(await _pending_duplicates(db, company_id=actor.company_id, master_type=data.master_type, values=normalized, exclude_request_id=data.request_id))
    return MasterRequestDuplicateCheckRead(master_type=data.master_type, requested_name=requested_name, normalized_name=normalize_name(requested_name), matches=matches)


async def create_request(db: AsyncSession, *, actor: User, data: MasterRequestCreate, request: Request | None = None) -> MasterRequestDetailRead:
    _require_permission(actor, "master_requests.create")
    normalized = await _validate_relation_inputs(db, actor.company_id, data.master_type, data.values)
    requested_name = _requested_name(data.master_type, normalized)
    row = MasterRequest(
        company_id=actor.company_id,
        requester_user_id=actor.id,
        master_type=data.master_type.value,
        status=MasterRequestStatus.DRAFT.value,
        requested_name=requested_name,
        normalized_name=normalize_name(requested_name),
        description=_string(data.description),
    )
    db.add(row)
    await db.flush()
    await _replace_values(db, row, normalized)
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "created", after={"master_type": row.master_type, "requested_name": row.requested_name}, request=request, entity_label=row.requested_name, description="Master request created")
    return _detail(row)


async def list_my_requests(
    db: AsyncSession,
    *,
    actor: User,
    page: int,
    size: int,
    search: str | None = None,
    status: MasterRequestStatus | None = None,
    master_type: MasterRequestType | None = None,
) -> MasterRequestPage:
    _require_permission(actor, "master_requests.view_own")
    rows, total = await master_request_repo.list(db, company_id=actor.company_id, requester_ids={actor.id}, page=page, size=size, search=search, status=status, master_type=master_type)
    return MasterRequestPage(items=[_summary(row) for row in rows], total=total, page=page, size=size)


async def get_my_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID) -> MasterRequestDetailRead:
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    return _detail(row)


async def update_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, data: MasterRequestUpdate, request: Request | None = None) -> MasterRequestDetailRead:
    _require_permission(actor, "master_requests.edit_own")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    if row.requester_user_id != actor.id:
        raise HTTPException(403, "You can edit only your own requests")
    if _request_status(row) not in {MasterRequestStatus.DRAFT, MasterRequestStatus.RETURNED}:
        raise HTTPException(422, "Only draft or returned requests can be edited")
    before = {"description": row.description, **_values_map(row)}
    if data.description is not None:
        row.description = _string(data.description)
    if data.values is not None:
        normalized = await _validate_relation_inputs(db, actor.company_id, MasterRequestType(row.master_type), data.values)
        row.requested_name = _requested_name(MasterRequestType(row.master_type), normalized)
        row.normalized_name = normalize_name(row.requested_name)
        await _replace_values(db, row, normalized)
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "updated", before=before, after={"description": row.description, **_values_map(row)}, request=request, entity_label=row.requested_name, description="Master request updated")
    return _detail(row)


async def submit_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.submit")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    if row.requester_user_id != actor.id:
        raise HTTPException(403, "You can submit only your own requests")
    _transition(row, MasterRequestStatus.SUBMITTED)
    row.submitted_at = utcnow()
    matches = await duplicate_check(db, actor=actor, data=MasterRequestDuplicateCheck(master_type=MasterRequestType(row.master_type), values=_values_map(row), request_id=row.id))
    row.duplicate_snapshot = {"matches": [item.model_dump(mode="json") for item in matches.matches]}
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "submitted", after={"status": row.status}, request=request, entity_label=row.requested_name, description="Master request submitted")
    await _notify_admins(db, company_id=actor.company_id, row=row)
    return MasterRequestActionResult(request=_detail(row, matches.matches), message="Master request submitted")


async def cancel_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.cancel")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    if row.requester_user_id != actor.id:
        raise HTTPException(403, "You can cancel only your own requests")
    _transition(row, MasterRequestStatus.CANCELLED)
    row.cancelled_at = utcnow()
    row.resolved_at = utcnow()
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "cancelled", after={"status": row.status}, request=request, entity_label=row.requested_name, description="Master request cancelled")
    return MasterRequestActionResult(request=_detail(row), message="Master request cancelled")


async def list_admin_requests(
    db: AsyncSession,
    *,
    actor: User,
    page: int,
    size: int,
    search: str | None = None,
    status: MasterRequestStatus | None = None,
    master_type: MasterRequestType | None = None,
) -> MasterRequestPage:
    _require_permission(actor, "master_requests.review", "master_requests.view_team", "master_requests.recommend")
    requester_ids = await _requester_scope_ids(db, actor)
    rows, total = await master_request_repo.list(db, company_id=actor.company_id, requester_ids=requester_ids, page=page, size=size, search=search, status=status, master_type=master_type)
    return MasterRequestPage(items=[_summary(row) for row in rows], total=total, page=page, size=size)


async def get_admin_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID) -> MasterRequestDetailRead:
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    matches = [DuplicateMatchRead(**item) for item in (row.duplicate_snapshot or {}).get("matches", [])]
    return _detail(row, matches)


async def start_review(db: AsyncSession, *, actor: User, request_id: uuid.UUID, data: MasterRequestStartReview, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.review", "master_requests.assign_reviewer")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    _transition(row, MasterRequestStatus.UNDER_REVIEW)
    reviewer_id = data.reviewer_user_id or actor.id
    reviewer = await db.get(User, reviewer_id)
    if not reviewer or reviewer.company_id != actor.company_id or reviewer.is_deleted:
        raise HTTPException(404, "Reviewer not found")
    row.reviewer_user_id = reviewer.id
    row.reviewed_at = utcnow()
    if data.comment:
        await _add_comment(db, row, actor, data.comment, is_internal=True, status_marker=MasterRequestStatus.UNDER_REVIEW.value)
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "under_review", after={"status": row.status, "reviewer_user_id": str(row.reviewer_user_id)}, request=request, entity_label=row.requested_name, description="Master request moved to review")
    return MasterRequestActionResult(request=_detail(row), message="Master request is now under review")


async def recommend_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.recommend")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    if _request_status(row) != MasterRequestStatus.SUBMITTED:
        raise HTTPException(422, "Only submitted requests can be recommended")
    row.status = MasterRequestStatus.UNDER_REVIEW.value
    row.reviewer_user_id = actor.id
    row.reviewed_at = utcnow()
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "recommended", after={"status": row.status}, request=request, entity_label=row.requested_name, description="Manager recommended master request")
    return MasterRequestActionResult(request=_detail(row), message="Master request recommended for review")


async def return_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, data: MasterRequestReturnPayload, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.review")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    _transition(row, MasterRequestStatus.RETURNED)
    await _add_comment(db, row, actor, data.reason, is_internal=False, status_marker=MasterRequestStatus.RETURNED.value)
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "returned", after={"status": row.status}, request=request, entity_label=row.requested_name, description="Master request returned for revision")
    await _notify_requester(db, row=row, event_type="master_request_returned", title="Master request returned", message=f"{row.requested_name} was returned for revision.")
    return MasterRequestActionResult(request=_detail(row), message="Master request returned")


async def _survey_entries_for_request(db: AsyncSession, *, company_id: uuid.UUID, request_id: uuid.UUID) -> dict[uuid.UUID, SurveyEntry]:
    rows = list(
        (
            await db.scalars(
                select(SurveyEntry)
                .options(selectinload(SurveyEntry.values))
                .join(MasterRequestLink, MasterRequestLink.target_entity_id == SurveyEntry.id)
                .where(
                    SurveyEntry.company_id == company_id,
                    MasterRequestLink.company_id == company_id,
                    MasterRequestLink.master_request_id == request_id,
                    MasterRequestLink.target_entity_type == "survey_entry",
                )
            )
        ).all()
    )
    entry_by_id = {row.id: row for row in rows}
    value_rows = list(
        (
            await db.scalars(
                select(SurveyEntryValue)
                .join(SurveyEntry, SurveyEntryValue.survey_entry_id == SurveyEntry.id)
                .where(SurveyEntry.company_id == company_id)
            )
        ).all()
    )
    for value in value_rows:
        payload = master_reference_payload(value.value_json)
        if payload and str(payload.get("request_id") or "").strip() == str(request_id):
            entry = await db.scalar(
                select(SurveyEntry)
                .options(selectinload(SurveyEntry.values))
                .where(
                    SurveyEntry.id == value.survey_entry_id,
                    SurveyEntry.company_id == company_id,
                )
            )
            if entry:
                entry_by_id[entry.id] = entry
    return entry_by_id


def _request_link_master_type(link: MasterRequestLink, row: MasterRequest) -> MasterRequestType:
    raw = str((link.link_metadata or {}).get("master_type") or row.master_type).strip().lower()
    try:
        return MasterRequestType(raw)
    except ValueError:
        return MasterRequestType(row.master_type)


async def _resolve_linked_surveys(
    db: AsyncSession,
    *,
    actor: User,
    row: MasterRequest,
    official_master_id: uuid.UUID,
    resolution_type: str,
    request: Request | None = None,
) -> int:
    entry_by_id = await _survey_entries_for_request(db, company_id=row.company_id, request_id=row.id)
    if not entry_by_id:
        return 0

    resolved = 0
    for link in row.links:
        if link.target_entity_type != "survey_entry" or link.target_entity_id not in entry_by_id:
            continue
        entry = entry_by_id[link.target_entity_id]
        master_type = _request_link_master_type(link, row)
        field_key = str((link.link_metadata or {}).get("field_key") or "").strip()
        target_value: SurveyEntryValue | None = None
        if field_key:
            target_value = next((value for value in entry.values if value.field_key == field_key), None)
        if target_value is None:
            for value in entry.values:
                payload = master_reference_payload(value.value_json, master_type)
                if payload and str(payload.get("request_id") or "").strip() == str(row.id):
                    target_value = value
                    field_key = value.field_key
                    break

        display_value = row.requested_name
        if target_value is not None:
            payload = master_reference_payload(target_value.value_json, master_type)
            if payload and payload.get("display_value"):
                display_value = str(payload["display_value"])
            elif target_value.value_text:
                display_value = target_value.value_text

        changed = False
        fk_attr = FK_ATTR_BY_MASTER_TYPE.get(master_type)
        if fk_attr and getattr(entry, fk_attr, None) != official_master_id:
            setattr(entry, fk_attr, official_master_id)
            changed = True

        if target_value is not None:
            next_value = build_master_reference_value(
                master_type=master_type,
                source="official_master",
                official_master_id=official_master_id,
                request_id=row.id,
                display_value=display_value,
                request_status=row.status.value if isinstance(row.status, MasterRequestStatus) else str(row.status),
            )
            if target_value.value_json != next_value:
                target_value.value_json = next_value
                if target_value.value_text != display_value:
                    target_value.value_text = display_value
                changed = True

        next_metadata = dict(link.link_metadata or {})
        next_metadata["field_key"] = field_key or next_metadata.get("field_key")
        next_metadata["master_type"] = master_type.value
        next_metadata["resolved_master_id"] = str(official_master_id)
        next_metadata["resolved_at"] = utcnow().isoformat()
        next_metadata["request_status"] = row.status.value if isinstance(row.status, MasterRequestStatus) else str(row.status)
        if link.link_type != resolution_type or link.link_metadata != next_metadata:
            link.link_type = resolution_type
            link.link_metadata = next_metadata
            changed = True

        if changed:
            await audit(
                db,
                row.company_id,
                actor.id,
                "survey_entry",
                entry.id,
                "master_request_resolved",
                after={
                    "master_request_id": str(row.id),
                    "master_type": master_type.value,
                    "official_master_id": str(official_master_id),
                    "resolution_type": resolution_type,
                },
                request=request,
                entity_label=entry.reference_code or str(entry.id),
                description="Survey master request reference resolved to official master",
            )
        resolved += 1

    return resolved


async def _mark_linked_surveys_rejected(
    db: AsyncSession,
    *,
    actor: User,
    row: MasterRequest,
    request: Request | None = None,
) -> int:
    entry_by_id = await _survey_entries_for_request(db, company_id=row.company_id, request_id=row.id)
    if not entry_by_id:
        return 0

    updated = 0
    for link in row.links:
        if link.target_entity_type != "survey_entry" or link.target_entity_id not in entry_by_id:
            continue
        entry = entry_by_id[link.target_entity_id]
        master_type = _request_link_master_type(link, row)
        field_key = str((link.link_metadata or {}).get("field_key") or "").strip()
        target_value: SurveyEntryValue | None = None
        if field_key:
            target_value = next((value for value in entry.values if value.field_key == field_key), None)
        if target_value is None:
            for value in entry.values:
                payload = master_reference_payload(value.value_json, master_type)
                if payload and str(payload.get("request_id") or "").strip() == str(row.id):
                    target_value = value
                    field_key = value.field_key
                    break

        display_value = row.requested_name
        if target_value is not None:
            payload = master_reference_payload(target_value.value_json, master_type)
            if payload and payload.get("display_value"):
                display_value = str(payload["display_value"])
            elif target_value.value_text:
                display_value = target_value.value_text
            next_value = build_master_reference_value(
                master_type=master_type,
                source="master_request",
                official_master_id=None,
                request_id=row.id,
                display_value=display_value,
                request_status=MasterRequestStatus.REJECTED.value,
            )
            if target_value.value_json != next_value:
                target_value.value_json = next_value
                if target_value.value_text != display_value:
                    target_value.value_text = display_value

        next_metadata = dict(link.link_metadata or {})
        next_metadata["field_key"] = field_key or next_metadata.get("field_key")
        next_metadata["master_type"] = master_type.value
        next_metadata["request_status"] = MasterRequestStatus.REJECTED.value
        next_metadata["rejected_at"] = utcnow().isoformat()
        if link.link_type != "rejected_reference" or link.link_metadata != next_metadata:
            link.link_type = "rejected_reference"
            link.link_metadata = next_metadata
        await audit(
            db,
            row.company_id,
            actor.id,
            "survey_entry",
            entry.id,
            "master_request_rejected",
            after={
                "master_request_id": str(row.id),
                "master_type": master_type.value,
                "master_request_status": MasterRequestStatus.REJECTED.value,
            },
            request=request,
            entity_label=entry.reference_code or str(entry.id),
            description="Linked master request was rejected",
        )
        updated += 1
    return updated


async def reject_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, data: MasterRequestRejectPayload, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.reject")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    _transition(row, MasterRequestStatus.REJECTED)
    row.resolved_at = utcnow()
    await _add_comment(db, row, actor, data.reason, is_internal=False, status_marker=MasterRequestStatus.REJECTED.value)
    await _mark_linked_surveys_rejected(db, actor=actor, row=row, request=request)
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "rejected", after={"status": row.status}, request=request, entity_label=row.requested_name, description="Master request rejected")
    await _notify_requester(db, row=row, event_type="master_request_rejected", title="Master request rejected", message=f"{row.requested_name} was rejected.")
    return MasterRequestActionResult(request=_detail(row), message="Master request rejected")


def _parse_hhmm(val: str | None):
    if not val:
        return None
    try:
        parts = str(val).strip().split(":")
        from datetime import time as time_type
        return time_type(int(parts[0]), int(parts[1]))
    except Exception:
        return None


def _days_from_label(label: str | None) -> list[int]:
    if not label:
        return [0, 1, 2, 3, 4, 5]
    s = label.lower()
    if "daily" in s:
        return [0, 1, 2, 3, 4, 5, 6]
    if "mon - fri" in s:
        return [0, 1, 2, 3, 4]
    if "mon, wed, fri" in s:
        return [0, 2, 4]
    if "tue, thu, sat" in s:
        return [1, 3, 5]
    if "sat - sun" in s:
        return [5, 6]
    return [0, 1, 2, 3, 4, 5]


async def _create_official_master(
    db: AsyncSession,
    *,
    company_id: uuid.UUID,
    master_type: MasterRequestType,
    values: dict[str, Any],
    requester_user_id: uuid.UUID | None = None,
) -> tuple[str, uuid.UUID, str]:
    extra_clinic = {k: values.get(k) for k in ("clinic_name", "clinic_address", "clinic_days", "clinic_start_time", "clinic_end_time")}
    if master_type == MasterRequestType.DOCTOR:
        doc_values = {k: v for k, v in values.items() if k not in {"clinic_name", "clinic_address", "clinic_days", "clinic_start_time", "clinic_end_time"}}
        validated = DoctorCreate(**doc_values)
        payload = validated.model_dump(exclude_none=True)
        if not payload.get("doctor_code"):
            payload["doctor_code"] = await next_doctor_code(db, company_id)
        payload["normalized_name"] = normalize_name(payload["name"])
        row = Doctor(company_id=company_id, **payload)
        db.add(row)
        await db.flush()
        if any(extra_clinic.values()):
            loc = DoctorPracticeLocation(
                company_id=company_id,
                doctor_id=row.id,
                location_type="clinic",
                hospital_id=payload.get("hospital_id"),
                clinic_name=extra_clinic.get("clinic_name") or f"{row.name} Clinic",
                address=extra_clinic.get("clinic_address"),
                territory_id=payload.get("territory_id"),
                location_verification_status="manually_verified",
            )
            db.add(loc)
            await db.flush()
            st = _parse_hhmm(extra_clinic.get("clinic_start_time"))
            et = _parse_hhmm(extra_clinic.get("clinic_end_time"))
            if st and et:
                for dow in _days_from_label(extra_clinic.get("clinic_days")):
                    db.add(DoctorPracticeSchedule(company_id=company_id, practice_location_id=loc.id, day_of_week=dow, start_time=st, end_time=et))
                await db.flush()
        return master_type.value, row.id, row.name
    elif master_type == MasterRequestType.RETAILER:
        validated = RetailerCreate(**values)
        payload = validated.model_dump(exclude_none=True)
        payload["normalized_name"] = normalize_name(payload["name"])
        row = Retailer(company_id=company_id, **payload)
    elif master_type == MasterRequestType.HOSPITAL:
        validated = HospitalCreate(**values)
        payload = validated.model_dump(exclude_none=True)
        payload["normalized_name"] = normalize_name(payload["name"])
        row = Hospital(company_id=company_id, **payload)
    elif master_type == MasterRequestType.COMPETITOR:
        validated = CompetitorCreate(**values)
        payload = validated.model_dump(exclude_none=True)
        row = Competitor(company_id=company_id, **payload)
    elif master_type == MasterRequestType.TERRITORY:
        validated = TerritoryCreate(**values)
        payload = validated.model_dump(exclude_none=True)
        row = Territory(company_id=company_id, **payload)
    elif master_type == MasterRequestType.RETAILER_LOCATION_UPDATE:
        retailer = await db.get(Retailer, values.get("retailer_id"))
        if not retailer or retailer.company_id != company_id or retailer.is_deleted:
            raise HTTPException(404, "Target retailer not found")
        retailer.latitude = values.get("latitude")
        retailer.longitude = values.get("longitude")
        retailer.location_accuracy_meters = values.get("location_accuracy_meters")
        retailer.location_source = values.get("location_source")
        retailer.location_captured_at = utcnow()
        retailer.location_captured_by = requester_user_id
        retailer.location_verification_status = "gps_verified" if values.get("location_source") == "gps" else "manually_verified"
        db.add(retailer)
        await db.flush()
        return MasterRequestType.RETAILER.value, retailer.id, retailer.name
    elif master_type == MasterRequestType.BEAT:
        validated = BeatCreate(**values)
        payload = validated.model_dump(exclude_none=True)
        row = Beat(company_id=company_id, **payload)
    elif master_type == MasterRequestType.PRACTICE_LOCATION:
        loc_values = {k: v for k, v in values.items() if k not in {"clinic_days", "clinic_start_time", "clinic_end_time"}}
        validated = DoctorPracticeLocationCreate(**loc_values)
        payload = validated.model_dump(exclude_none=True)
        row = DoctorPracticeLocation(company_id=company_id, **payload)
        db.add(row)
        await db.flush()
        st = _parse_hhmm(extra_clinic.get("clinic_start_time"))
        et = _parse_hhmm(extra_clinic.get("clinic_end_time"))
        if st and et:
            for dow in _days_from_label(extra_clinic.get("clinic_days")):
                db.add(DoctorPracticeSchedule(company_id=company_id, practice_location_id=row.id, day_of_week=dow, start_time=st, end_time=et))
            await db.flush()
        return master_type.value, row.id, getattr(row, "clinic_name", None) or f"Practice location ({row.location_type})"
    else:
        raise HTTPException(422, "Unsupported master type")
    db.add(row)
    await db.flush()
    if master_type == MasterRequestType.PRACTICE_LOCATION:
        return master_type.value, row.id, getattr(row, "clinic_name", None) or f"Practice location ({row.location_type})"
    return master_type.value, row.id, getattr(row, "name", getattr(row, "area", str(row.id)))


async def approve_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.approve")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    if _request_status(row) != MasterRequestStatus.UNDER_REVIEW:
        raise HTTPException(422, "Only requests under review can be approved")
    values = await _validate_relation_inputs(db, actor.company_id, MasterRequestType(row.master_type), _values_map(row))
    duplicates = await _official_duplicates(db, company_id=actor.company_id, master_type=MasterRequestType(row.master_type), values=values)
    if duplicates:
        raise HTTPException(409, "Duplicate official master exists; use merge instead")
    nested = await db.begin_nested()
    try:
        entity_type, created_id, label = await _create_official_master(
            db, company_id=actor.company_id, master_type=MasterRequestType(row.master_type), values=values, requester_user_id=row.requester_user_id
        )
        row.status = MasterRequestStatus.APPROVED.value
        row.created_master_type = entity_type
        row.created_master_id = created_id
        row.resolved_at = utcnow()
        await _add_link(db, row, actor, link_type="official_master", target_entity_type=entity_type, target_entity_id=created_id, target_label=label)
        await _resolve_linked_surveys(db, actor=actor, row=row, official_master_id=created_id, resolution_type="resolved_to_official", request=request)
        await audit(db, actor.company_id, actor.id, "master_request", row.id, "approved", after={"status": row.status, "created_master_id": str(created_id)}, request=request, entity_label=row.requested_name, description="Master request approved")
        await audit(db, actor.company_id, actor.id, "master_request", row.id, "official_master_created", after={"entity_type": entity_type, "entity_id": str(created_id)}, request=request, entity_label=label, description="Official master created from request")
        await nested.commit()
    except Exception:
        await nested.rollback()
        raise
    if MasterRequestType(row.master_type) == MasterRequestType.RETAILER_LOCATION_UPDATE:
        approved_message = f"{row.requested_name} was approved and the retailer location was updated."
    else:
        approved_message = f"{row.requested_name} was approved and created as an official master."
    await _notify_requester(db, row=row, event_type="master_request_approved", title="Master request approved", message=approved_message)
    return MasterRequestActionResult(request=_detail(row), message="Master request approved")


async def merge_request(db: AsyncSession, *, actor: User, request_id: uuid.UUID, data: MasterRequestMergePayload, request: Request | None = None) -> MasterRequestActionResult:
    _require_permission(actor, "master_requests.merge")
    row = await master_request_repo.get(db, company_id=actor.company_id, request_id=request_id)
    if not row:
        raise HTTPException(404, "Master request not found")
    await _ensure_visible(db, actor, row)
    if _request_status(row) != MasterRequestStatus.UNDER_REVIEW:
        raise HTTPException(422, "Only requests under review can be merged")
    if MasterRequestType(row.master_type) == MasterRequestType.RETAILER_LOCATION_UPDATE:
        raise HTTPException(422, "Location update requests cannot be merged; approve or reject instead")
    model_map = {
        MasterRequestType.DOCTOR: Doctor,
        MasterRequestType.RETAILER: Retailer,
        MasterRequestType.HOSPITAL: Hospital,
        MasterRequestType.COMPETITOR: Competitor,
        MasterRequestType.TERRITORY: Territory,
        MasterRequestType.BEAT: Beat,
        MasterRequestType.PRACTICE_LOCATION: DoctorPracticeLocation,
    }
    model = model_map[MasterRequestType(row.master_type)]
    target = await db.get(model, data.existing_master_id)
    if not target or target.company_id != actor.company_id or target.is_deleted:
        raise HTTPException(404, "Target master not found")
    row.status = MasterRequestStatus.MERGED.value
    row.created_master_type = MasterRequestType(row.master_type).value
    row.created_master_id = target.id
    row.resolved_at = utcnow()
    if data.comment:
        await _add_comment(db, row, actor, data.comment, is_internal=False, status_marker=MasterRequestStatus.MERGED.value)
    await _add_link(db, row, actor, link_type="merged_into", target_entity_type=MasterRequestType(row.master_type).value, target_entity_id=target.id, target_label=getattr(target, "name", None))
    await _resolve_linked_surveys(db, actor=actor, row=row, official_master_id=target.id, resolution_type="merged_to_existing", request=request)
    await audit(db, actor.company_id, actor.id, "master_request", row.id, "merged", after={"status": row.status, "created_master_id": str(target.id)}, request=request, entity_label=row.requested_name, description="Master request merged into an existing official master")
    await _notify_requester(db, row=row, event_type="master_request_merged", title="Master request merged", message=f"{row.requested_name} was merged into an existing official master.")
    return MasterRequestActionResult(request=_detail(row), message="Master request merged")



async def backfill_master_request_survey_references(
    db: AsyncSession,
    *,
    actor: User,
    company_id: uuid.UUID | None = None,
    request: Request | None = None,
) -> dict[str, int]:
    filters = [MasterRequest.is_deleted.is_(False)]
    if company_id:
        filters.append(MasterRequest.company_id == company_id)
    rows = list((await db.scalars(select(MasterRequest).options(selectinload(MasterRequest.links), selectinload(MasterRequest.values)).where(*filters))).all())
    counts = {"approved": 0, "merged": 0, "rejected": 0}
    for row in rows:
        status = row.status if isinstance(row.status, MasterRequestStatus) else MasterRequestStatus(str(row.status))
        if status == MasterRequestStatus.APPROVED and row.created_master_id:
            counts["approved"] += await _resolve_linked_surveys(
                db,
                actor=actor,
                row=row,
                official_master_id=row.created_master_id,
                resolution_type="resolved_to_official",
                request=request,
            )
        elif status == MasterRequestStatus.MERGED and row.created_master_id:
            counts["merged"] += await _resolve_linked_surveys(
                db,
                actor=actor,
                row=row,
                official_master_id=row.created_master_id,
                resolution_type="merged_to_existing",
                request=request,
            )
        elif status == MasterRequestStatus.REJECTED:
            counts["rejected"] += await _mark_linked_surveys_rejected(db, actor=actor, row=row, request=request)
    return counts
