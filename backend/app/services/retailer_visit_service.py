import uuid
from datetime import date as date_type
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.master import Competitor, Doctor, Product, Retailer, Territory
from app.models.retailer_visit import RetailerVisit, VisitStatus
from app.models.user import Company, RoleCode, User
from app.models.workforce import EmployeeTerritoryAssignment
from app.schemas.notification import NotificationCreate
from app.schemas.retailer_visit import RetailerVisitCreate, RetailerVisitUpdate, VisitCancelRequest, VisitCheckInRequest, VisitCheckOutRequest
from app.models.order import Order
from app.services import geo_service
from app.services.audit_service import audit
from app.services.notification_service import notification_service
from app.services.order_service import promote_visit_to_order
from app.services.organization_service import visible_user_ids

ADMIN_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}
EDITABLE_STATUSES = {VisitStatus.DRAFT.value, VisitStatus.CHECKED_IN.value, VisitStatus.IN_PROGRESS.value}


def _decimal_round(value: float) -> Decimal:
    return Decimal(str(round(value, 2)))


async def _mr_assigned_to_territory(db: AsyncSession, mr_user: User, territory_id: uuid.UUID) -> bool:
    if mr_user.territory_id == territory_id:
        return True
    exists = await db.scalar(
        select(EmployeeTerritoryAssignment.id).where(
            EmployeeTerritoryAssignment.user_id == mr_user.id,
            EmployeeTerritoryAssignment.territory_id == territory_id,
            EmployeeTerritoryAssignment.is_active.is_(True),
        )
    )
    return exists is not None


async def _visit_reference_candidate(db: AsyncSession, company_id: uuid.UUID, now) -> str:
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start_of_month.month == 12:
        next_month = start_of_month.replace(year=start_of_month.year + 1, month=1)
    else:
        next_month = start_of_month.replace(month=start_of_month.month + 1)
    count = await db.scalar(
        select(func.count()).select_from(RetailerVisit).where(
            RetailerVisit.company_id == company_id,
            RetailerVisit.created_at >= start_of_month,
            RetailerVisit.created_at < next_month,
        )
    )
    return f"RV-{now:%Y%m}-{int(count or 0) + 1:05d}"


async def _ensure_visit_access(db: AsyncSession, actor: User, visit: RetailerVisit) -> None:
    if actor.role.code in ADMIN_ROLES:
        return
    if visit.mr_user_id == actor.id:
        return
    if actor.role.code == RoleCode.MANAGER.value:
        scope = await visible_user_ids(db, actor)
        if scope is None or visit.mr_user_id in scope:
            return
    raise HTTPException(403, "Insufficient permissions")


async def _fetch_visit(db: AsyncSession, company_id: uuid.UUID, visit_id: uuid.UUID) -> RetailerVisit | None:
    return await db.scalar(select(RetailerVisit).where(RetailerVisit.id == visit_id, RetailerVisit.company_id == company_id))


async def get_visit_detail(db: AsyncSession, actor: User, visit_id: uuid.UUID) -> RetailerVisit:
    visit = await _fetch_visit(db, actor.company_id, visit_id)
    if not visit:
        raise HTTPException(404, "Retailer visit not found")
    await _ensure_visit_access(db, actor, visit)
    return visit


async def get_editable_visit(db: AsyncSession, actor: User, visit_id: uuid.UUID) -> RetailerVisit:
    visit = await get_visit_detail(db, actor, visit_id)
    if visit.status not in EDITABLE_STATUSES:
        raise HTTPException(422, "This visit is locked and can no longer be edited")
    return visit


async def next_row_order(db: AsyncSession, child_model: type, retailer_visit_id: uuid.UUID) -> int:
    current_max = await db.scalar(select(func.max(child_model.row_order)).where(child_model.retailer_visit_id == retailer_visit_id))
    return int(current_max or 0) + 1


async def create_visit(db: AsyncSession, actor: User, data: RetailerVisitCreate, request: Request | None = None) -> RetailerVisit:
    retailer = await db.scalar(select(Retailer).where(Retailer.id == data.retailer_id, Retailer.company_id == actor.company_id, Retailer.is_deleted.is_(False)))
    if not retailer:
        raise HTTPException(404, "Retailer not found")

    territory = await db.scalar(select(Territory).where(Territory.id == data.territory_id, Territory.company_id == actor.company_id, Territory.is_deleted.is_(False)))
    if not territory:
        raise HTTPException(404, "Territory not found")

    beat_id = data.beat_id
    if beat_id:
        beat = await db.scalar(select(Beat).where(Beat.id == beat_id, Beat.company_id == actor.company_id, Beat.is_deleted.is_(False)))
        if not beat:
            raise HTTPException(404, "Beat not found")
        if beat.territory_id != territory.id:
            raise HTTPException(422, "Beat does not belong to the selected territory")
    elif retailer.beat_id:
        beat_id = retailer.beat_id

    if retailer.territory_id and retailer.territory_id != territory.id:
        raise HTTPException(422, "Visit territory does not match the retailer's assigned territory")
    if retailer.beat_id and beat_id and retailer.beat_id != beat_id:
        raise HTTPException(422, "Visit beat does not match the retailer's assigned beat")

    mr_user_id = data.mr_user_id or actor.id
    mr_user = await db.scalar(select(User).where(User.id == mr_user_id, User.company_id == actor.company_id, User.is_deleted.is_(False)))
    if not mr_user:
        raise HTTPException(404, "MR user not found")

    if actor.role.code == RoleCode.FIELD_STAFF.value and mr_user.id != actor.id:
        raise HTTPException(403, "Field staff can only create visits for themselves")
    if actor.role.code == RoleCode.MANAGER.value and mr_user.id != actor.id:
        scope = await visible_user_ids(db, actor)
        if scope is not None and mr_user.id not in scope:
            raise HTTPException(403, "Insufficient permissions")

    if actor.role.code not in ADMIN_ROLES:
        if not await _mr_assigned_to_territory(db, mr_user, territory.id):
            raise HTTPException(403, "MR is not assigned to this territory")

    visit: RetailerVisit | None = None
    for attempt in range(3):
        reference = await _visit_reference_candidate(db, actor.company_id, utcnow())
        if attempt:
            reference = f"{reference}-{uuid.uuid4().hex[:4].upper()}"
        candidate = RetailerVisit(
            company_id=actor.company_id,
            visit_reference=reference,
            retailer_id=retailer.id,
            territory_id=territory.id,
            beat_id=beat_id,
            mr_user_id=mr_user.id,
            visit_date=data.visit_date,
            status=VisitStatus.DRAFT.value,
            contact_person=data.contact_person,
            visit_purpose=data.visit_purpose,
            remarks=data.remarks,
            custom_values=data.custom_values or {},
        )
        savepoint = await db.begin_nested()
        db.add(candidate)
        try:
            await db.flush()
        except IntegrityError:
            await savepoint.rollback()
            continue
        await savepoint.commit()
        visit = candidate
        break
    if visit is None:
        raise HTTPException(409, "Could not generate a unique visit reference, please retry")

    await audit(
        db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.created",
        after={"visit_reference": visit.visit_reference, "retailer_id": str(retailer.id), "territory_id": str(territory.id), "mr_user_id": str(mr_user.id), "visit_date": str(data.visit_date)},
        request=request, entity_label=visit.visit_reference,
    )
    await db.commit()
    await db.refresh(visit)
    return visit


async def list_visits(
    db: AsyncSession,
    actor: User,
    *,
    status: str | None,
    retailer_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    beat_id: uuid.UUID | None,
    mr_user_id: uuid.UUID | None,
    visit_date_from: date_type | None,
    visit_date_to: date_type | None,
    search: str | None = None,
    page: int,
    size: int,
) -> tuple[list[RetailerVisit], int]:
    conditions = [RetailerVisit.company_id == actor.company_id]
    if actor.role.code not in ADMIN_ROLES:
        scope = await visible_user_ids(db, actor)
        if scope is not None:
            if not scope:
                return [], 0
            conditions.append(RetailerVisit.mr_user_id.in_(scope))
    if status:
        conditions.append(RetailerVisit.status == status)
    if retailer_id:
        conditions.append(RetailerVisit.retailer_id == retailer_id)
    if territory_id:
        conditions.append(RetailerVisit.territory_id == territory_id)
    if beat_id:
        conditions.append(RetailerVisit.beat_id == beat_id)
    if mr_user_id:
        conditions.append(RetailerVisit.mr_user_id == mr_user_id)
    if visit_date_from:
        conditions.append(RetailerVisit.visit_date >= visit_date_from)
    if visit_date_to:
        conditions.append(RetailerVisit.visit_date <= visit_date_to)
    if search:
        needle = f"%{search.strip()}%"
        matching_retailer_ids = select(Retailer.id).where(Retailer.company_id == actor.company_id, Retailer.name.ilike(needle))
        conditions.append(or_(RetailerVisit.visit_reference.ilike(needle), RetailerVisit.retailer_id.in_(matching_retailer_ids)))

    total = int((await db.scalar(select(func.count()).select_from(RetailerVisit).where(*conditions))) or 0)
    rows = list(
        (
            await db.scalars(
                select(RetailerVisit)
                .where(*conditions)
                .order_by(RetailerVisit.visit_date.desc(), RetailerVisit.created_at.desc())
                .offset((page - 1) * size)
                .limit(size)
            )
        ).all()
    )
    return rows, total


async def update_visit(db: AsyncSession, actor: User, visit_id: uuid.UUID, data: RetailerVisitUpdate, request: Request | None = None) -> RetailerVisit:
    visit = await get_editable_visit(db, actor, visit_id)
    payload = data.model_dump(exclude_unset=True)
    audit_payload = data.model_dump(exclude_unset=True, mode="json")
    before = {"visit_date": str(visit.visit_date), "contact_person": visit.contact_person, "visit_purpose": visit.visit_purpose, "remarks": visit.remarks, "custom_values": visit.custom_values}
    for key, value in payload.items():
        setattr(visit, key, value)
    await audit(db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.updated", before=before, after=audit_payload, request=request, entity_label=visit.visit_reference)
    await db.commit()
    await db.refresh(visit)
    return visit


def _validate_gps_fields(*, latitude: Any, longitude: Any, accuracy_meters: Any, location_source: Any, permission_state: Any) -> tuple[float, float, float, str, str]:
    try:
        latitude_v = geo_service.validate_latitude(latitude)
        longitude_v = geo_service.validate_longitude(longitude)
        accuracy_v = geo_service.validate_accuracy_meters(accuracy_meters)
        source_v = geo_service.validate_location_source(location_source)
        permission_v = geo_service.validate_permission_state(permission_state)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return latitude_v, longitude_v, accuracy_v, source_v, permission_v


async def check_in(db: AsyncSession, actor: User, visit_id: uuid.UUID, data: VisitCheckInRequest, request: Request | None = None) -> RetailerVisit:
    visit = await get_editable_visit(db, actor, visit_id)
    if visit.status != VisitStatus.DRAFT.value:
        raise HTTPException(422, f"Cannot check in from status {visit.status}")

    latitude, longitude, accuracy, source, permission_state = _validate_gps_fields(
        latitude=data.latitude, longitude=data.longitude, accuracy_meters=data.accuracy_meters, location_source=data.location_source, permission_state=data.permission_state
    )

    retailer = await db.get(Retailer, visit.retailer_id)
    distance: Decimal | None = None
    if retailer is not None and retailer.latitude is not None and retailer.longitude is not None:
        distance = _decimal_round(geo_service.haversine_distance_meters(latitude, longitude, retailer.latitude, retailer.longitude))

    visit.check_in_latitude = Decimal(str(latitude))
    visit.check_in_longitude = Decimal(str(longitude))
    visit.check_in_accuracy_meters = Decimal(str(accuracy))
    visit.check_in_at = utcnow()
    visit.check_in_location_source = source
    visit.check_in_permission_state = permission_state
    visit.check_in_heading = data.heading
    visit.check_in_speed = data.speed
    visit.check_in_altitude = data.altitude
    if data.location_exception_reason:
        visit.location_exception_reason = data.location_exception_reason
    if distance is not None:
        visit.retailer_distance_meters = distance
    visit.status = VisitStatus.CHECKED_IN.value

    await audit(
        db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.checked_in",
        after={"latitude": str(latitude), "longitude": str(longitude), "accuracy_meters": str(accuracy), "location_source": source, "retailer_distance_meters": str(distance) if distance is not None else None},
        request=request, entity_label=visit.visit_reference,
    )
    await db.commit()
    await db.refresh(visit)
    return visit


async def check_out(db: AsyncSession, actor: User, visit_id: uuid.UUID, data: VisitCheckOutRequest, request: Request | None = None) -> RetailerVisit:
    visit = await get_editable_visit(db, actor, visit_id)
    if visit.check_in_at is None:
        raise HTTPException(422, "Check-in must be completed before check-out")

    latitude, longitude, accuracy, source, permission_state = _validate_gps_fields(
        latitude=data.latitude, longitude=data.longitude, accuracy_meters=data.accuracy_meters, location_source=data.location_source, permission_state=data.permission_state
    )

    visit.check_out_latitude = Decimal(str(latitude))
    visit.check_out_longitude = Decimal(str(longitude))
    visit.check_out_accuracy_meters = Decimal(str(accuracy))
    visit.check_out_at = utcnow()
    visit.check_out_location_source = source
    visit.check_out_permission_state = permission_state
    visit.check_out_heading = data.heading
    visit.check_out_speed = data.speed
    visit.check_out_altitude = data.altitude

    await audit(
        db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.checked_out",
        after={"latitude": str(latitude), "longitude": str(longitude), "accuracy_meters": str(accuracy), "location_source": source},
        request=request, entity_label=visit.visit_reference,
    )
    await db.commit()
    await db.refresh(visit)
    return visit


async def start_visit(db: AsyncSession, actor: User, visit_id: uuid.UUID, request: Request | None = None) -> RetailerVisit:
    visit = await get_editable_visit(db, actor, visit_id)
    if visit.status == VisitStatus.DRAFT.value:
        if actor.role.code not in (ADMIN_ROLES | {RoleCode.MANAGER.value}):
            raise HTTPException(422, "Visit must be checked in before it can start")
    elif visit.status != VisitStatus.CHECKED_IN.value:
        raise HTTPException(422, f"Cannot start a visit from status {visit.status}")

    visit.status = VisitStatus.IN_PROGRESS.value
    visit.started_at = utcnow()
    await audit(db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.started", after={"status": visit.status}, request=request, entity_label=visit.visit_reference)
    await db.commit()
    await db.refresh(visit)
    return visit


async def _notify_submission(db: AsyncSession, *, visit: RetailerVisit) -> None:
    mr_user = await db.get(User, visit.mr_user_id)
    if not mr_user:
        return
    retailer = await db.get(Retailer, visit.retailer_id)
    retailer_name = retailer.name if retailer else "a retailer"
    await notification_service.notify_managers_for_company(
        db,
        company_id=visit.company_id,
        subject_user=mr_user,
        payload_builder=lambda recipient: NotificationCreate(
            recipient_user_id=recipient.id,
            type="retailer_visit_submitted",
            title="Retailer visit submitted",
            message=f"{mr_user.name} submitted a visit to {retailer_name} ({visit.visit_reference}).",
            severity="info",
            entity_type="retailer_visit",
            entity_id=visit.id,
            action_url=f"/retailer-visits/{visit.id}",
        ),
    )


async def _notify_order_created(db: AsyncSession, *, visit: RetailerVisit, order: Order) -> None:
    mr_user = await db.get(User, visit.mr_user_id)
    if not mr_user:
        return
    retailer = await db.get(Retailer, visit.retailer_id)
    retailer_name = retailer.name if retailer else "a retailer"
    await notification_service.notify_managers_for_company(
        db,
        company_id=visit.company_id,
        subject_user=mr_user,
        payload_builder=lambda recipient: NotificationCreate(
            recipient_user_id=recipient.id,
            type="order_created",
            title="New order collected",
            message=f"{mr_user.name} collected an order ({order.order_reference}) from {retailer_name}.",
            severity="info",
            entity_type="order",
            entity_id=order.id,
            action_url=f"/orders/{order.id}",
        ),
    )


async def submit_visit(db: AsyncSession, actor: User, visit_id: uuid.UUID, request: Request | None = None) -> RetailerVisit:
    visit = await get_editable_visit(db, actor, visit_id)

    if not visit.visit_date or not visit.retailer_id or not visit.territory_id or not visit.mr_user_id:
        raise HTTPException(422, "Required core visit fields are missing")

    has_children = bool(visit.products or visit.competitors or visit.doctor_references or visit.prescriptions)
    has_outcome = bool((visit.remarks or "").strip())
    if not has_children and not has_outcome:
        raise HTTPException(422, "Add at least one observation or a visit outcome remark before submitting")

    retailer = await db.get(Retailer, visit.retailer_id)
    if retailer is not None and retailer.latitude is not None and retailer.longitude is not None and visit.check_in_latitude is not None and visit.check_in_longitude is not None:
        visit.retailer_distance_meters = _decimal_round(
            geo_service.haversine_distance_meters(visit.check_in_latitude, visit.check_in_longitude, retailer.latitude, retailer.longitude)
        )

    visit.status = VisitStatus.SUBMITTED.value
    visit.completed_at = utcnow()
    await audit(db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.submitted", after={"status": visit.status}, request=request, entity_label=visit.visit_reference)
    order = await promote_visit_to_order(db, actor, visit, request=request)
    await db.commit()
    await db.refresh(visit)
    await _notify_submission(db, visit=visit)
    if order is not None:
        await _notify_order_created(db, visit=visit, order=order)
    return visit


async def cancel_visit(db: AsyncSession, actor: User, visit_id: uuid.UUID, data: VisitCancelRequest, request: Request | None = None) -> RetailerVisit:
    visit = await get_editable_visit(db, actor, visit_id)
    visit.status = VisitStatus.CANCELLED.value
    await audit(
        db, actor.company_id, actor.id, "retailer_visit", visit.id, "retailer_visit.cancelled",
        after={"status": visit.status, "reason": data.reason}, request=request, entity_label=visit.visit_reference, description=data.reason,
    )
    await db.commit()
    await db.refresh(visit)
    return visit


# ---------------------------------------------------------------------------
# Child row validation hooks (used by the nested visit-child router)
# ---------------------------------------------------------------------------


async def validate_product_payload(db: AsyncSession, user: User, visit: RetailerVisit, payload: dict[str, Any]) -> None:
    product_id = payload.get("product_id")
    if not product_id:
        raise HTTPException(422, "product_id is required")
    product = await db.scalar(select(Product).where(Product.id == product_id, Product.company_id == user.company_id, Product.is_deleted.is_(False)))
    if not product:
        raise HTTPException(404, "Product not found for this company")


async def validate_competitor_payload(db: AsyncSession, user: User, visit: RetailerVisit, payload: dict[str, Any]) -> None:
    mapped_product_id = payload.get("mapped_product_id")
    if mapped_product_id:
        product = await db.scalar(select(Product).where(Product.id == mapped_product_id, Product.company_id == user.company_id, Product.is_deleted.is_(False)))
        if not product:
            raise HTTPException(404, "Mapped product not found for this company")
    competitor_product_id = payload.get("competitor_product_id")
    if competitor_product_id:
        competitor = await db.scalar(select(Competitor).where(Competitor.id == competitor_product_id, Competitor.company_id == user.company_id, Competitor.is_deleted.is_(False)))
        if not competitor:
            raise HTTPException(404, "Competitor product not found for this company")
    competitor_company_id = payload.get("competitor_company_id")
    if competitor_company_id:
        company = await db.get(Company, competitor_company_id)
        if not company or company.is_deleted:
            raise HTTPException(404, "Competitor company not found")
    if not payload.get("competitor_product_id") and not payload.get("brand_name"):
        raise HTTPException(422, "Provide competitor_product_id or brand_name")


async def _validate_doctor_and_location(db: AsyncSession, user: User, payload: dict[str, Any]) -> None:
    doctor_id = payload.get("doctor_id")
    if not doctor_id:
        raise HTTPException(422, "doctor_id is required")
    doctor = await db.scalar(select(Doctor).where(Doctor.id == doctor_id, Doctor.company_id == user.company_id, Doctor.is_deleted.is_(False)))
    if not doctor:
        raise HTTPException(404, "Doctor not found for this company")
    practice_location_id = payload.get("practice_location_id")
    if practice_location_id:
        location = await db.scalar(
            select(DoctorPracticeLocation).where(
                DoctorPracticeLocation.id == practice_location_id, DoctorPracticeLocation.company_id == user.company_id, DoctorPracticeLocation.is_deleted.is_(False)
            )
        )
        if not location:
            raise HTTPException(404, "Practice location not found for this company")
        if location.doctor_id != doctor.id:
            raise HTTPException(422, "Practice location does not belong to the selected doctor")


async def validate_doctor_reference_payload(db: AsyncSession, user: User, visit: RetailerVisit, payload: dict[str, Any]) -> None:
    await _validate_doctor_and_location(db, user, payload)


async def validate_prescription_payload(db: AsyncSession, user: User, visit: RetailerVisit, payload: dict[str, Any]) -> None:
    await _validate_doctor_and_location(db, user, payload)
    product_id = payload.get("product_id")
    if product_id:
        product = await db.scalar(select(Product).where(Product.id == product_id, Product.company_id == user.company_id, Product.is_deleted.is_(False)))
        if not product:
            raise HTTPException(404, "Product not found for this company")
    competitor_product_id = payload.get("competitor_product_id")
    if competitor_product_id:
        competitor = await db.scalar(select(Competitor).where(Competitor.id == competitor_product_id, Competitor.company_id == user.company_id, Competitor.is_deleted.is_(False)))
        if not competitor:
            raise HTTPException(404, "Competitor product not found for this company")
    if not payload.get("product_id") and not payload.get("competitor_product_id"):
        raise HTTPException(422, "Provide product_id or competitor_product_id")
