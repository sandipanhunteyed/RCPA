import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, current_user, db_session, require_permissions
from app.api.routers.crud_factory import crud_router
from app.core.security import utcnow
from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.models.master import Doctor
from app.models.user import User
from app.repositories.doctor_practice import doctor_practice_location_repo, doctor_practice_schedule_repo
from app.schemas.common import Page
from app.schemas.doctor_practice import (
    DoctorGeotagQueueItem,
    DoctorGeotagReviewRequest,
    DoctorPracticeLocationCreate,
    DoctorPracticeLocationRead,
    DoctorPracticeLocationUpdate,
    DoctorPracticeScheduleCreate,
    DoctorPracticeScheduleRead,
    DoctorPracticeScheduleUpdate,
)
from app.services.doctor_practice_service import (
    list_locations_for_doctor,
    list_schedules_for_location,
    notify_practice_location_added,
    notify_schedule_added,
    sync_practice_location_capture_metadata,
    validate_practice_location_payload,
    validate_schedule_payload,
)

locations_router = crud_router(
    "/doctor-practice-locations",
    "doctor_practice_locations",
    DoctorPracticeLocation,
    doctor_practice_location_repo,
    DoctorPracticeLocationCreate,
    DoctorPracticeLocationUpdate,
    DoctorPracticeLocationRead,
    extra_validate=validate_practice_location_payload,
    after_create=notify_practice_location_added,
    after_update=sync_practice_location_capture_metadata,
)


@locations_router.get("/by-doctor/{doctor_id}", response_model=Page)
async def list_practice_locations_by_doctor(
    doctor_id: uuid.UUID,
    params: ListParams = Depends(),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    items, total = await list_locations_for_doctor(db, user, doctor_id, search=params.search, page=params.page, size=params.size, is_active=params.is_active)
    return Page(
        items=[DoctorPracticeLocationRead.model_validate(item).model_dump(mode="json") for item in items],
        total=total,
        page=params.page,
        size=params.size,
    )


@locations_router.get("/geotags/queue", response_model=list[DoctorGeotagQueueItem])
async def list_doctor_geotags_queue(
    status: str | None = Query(default=None),
    doctor_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[DoctorGeotagQueueItem]:
    stmt = (
        select(DoctorPracticeLocation, Doctor.name)
        .join(Doctor, Doctor.id == DoctorPracticeLocation.doctor_id)
        .where(
            DoctorPracticeLocation.company_id == user.company_id,
            DoctorPracticeLocation.is_deleted.is_(False),
            DoctorPracticeLocation.latitude.is_not(None),
            DoctorPracticeLocation.longitude.is_not(None),
        )
    )
    if status:
        stmt = stmt.where(DoctorPracticeLocation.location_verification_status == status)
    if doctor_id:
        stmt = stmt.where(DoctorPracticeLocation.doctor_id == doctor_id)
    stmt = stmt.order_by(DoctorPracticeLocation.updated_at.desc())
    rows = (await db.execute(stmt)).all()
    return [
        DoctorGeotagQueueItem(
            id=loc.id,
            doctor_id=loc.doctor_id,
            doctor_name=doc_name,
            clinic_name=loc.clinic_name,
            location_type=loc.location_type,
            address=loc.address,
            city=loc.city,
            latitude=loc.latitude,
            longitude=loc.longitude,
            location_accuracy_meters=loc.location_accuracy_meters,
            location_verification_status=loc.location_verification_status,
            location_captured_at=loc.location_captured_at,
            location_review_notes=loc.location_review_notes,
        )
        for loc, doc_name in rows
    ]


@locations_router.post("/{location_id}/approve-geotag", response_model=DoctorPracticeLocationRead)
async def approve_doctor_geotag(
    location_id: uuid.UUID,
    payload: DoctorGeotagReviewRequest | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("doctors.edit")),
) -> DoctorPracticeLocation:
    loc = await db.scalar(
        select(DoctorPracticeLocation).where(
            DoctorPracticeLocation.id == location_id,
            DoctorPracticeLocation.company_id == user.company_id,
            DoctorPracticeLocation.is_deleted.is_(False),
        )
    )
    if not loc:
        raise HTTPException(404, "Practice location not found")
    loc.location_verification_status = "verified"
    loc.location_reviewed_by = user.id
    loc.location_reviewed_at = utcnow()
    loc.location_review_notes = payload.notes if payload else None
    await db.commit()
    await db.refresh(loc)
    return loc


@locations_router.post("/{location_id}/reject-geotag", response_model=DoctorPracticeLocationRead)
async def reject_doctor_geotag(
    location_id: uuid.UUID,
    payload: DoctorGeotagReviewRequest | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("doctors.edit")),
) -> DoctorPracticeLocation:
    loc = await db.scalar(
        select(DoctorPracticeLocation).where(
            DoctorPracticeLocation.id == location_id,
            DoctorPracticeLocation.company_id == user.company_id,
            DoctorPracticeLocation.is_deleted.is_(False),
        )
    )
    if not loc:
        raise HTTPException(404, "Practice location not found")
    loc.location_verification_status = "rejected"
    loc.location_reviewed_by = user.id
    loc.location_reviewed_at = utcnow()
    loc.location_review_notes = payload.notes if payload else None
    await db.commit()
    await db.refresh(loc)
    return loc


schedules_router = crud_router(
    "/doctor-practice-schedules",
    "doctor_practice_schedules",
    DoctorPracticeSchedule,
    doctor_practice_schedule_repo,
    DoctorPracticeScheduleCreate,
    DoctorPracticeScheduleUpdate,
    DoctorPracticeScheduleRead,
    extra_validate=validate_schedule_payload,
    after_create=notify_schedule_added,
)


@schedules_router.get("/by-location/{practice_location_id}", response_model=Page)
async def list_schedules_by_location(
    practice_location_id: uuid.UUID,
    params: ListParams = Depends(),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    items, total = await list_schedules_for_location(db, user, practice_location_id, search=params.search, page=params.page, size=params.size, is_active=params.is_active)
    return Page(
        items=[DoctorPracticeScheduleRead.model_validate(item).model_dump(mode="json") for item in items],
        total=total,
        page=params.page,
        size=params.size,
    )
