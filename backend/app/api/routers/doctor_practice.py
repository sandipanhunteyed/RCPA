import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, current_user, db_session
from app.api.routers.crud_factory import crud_router
from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.models.user import User
from app.repositories.doctor_practice import doctor_practice_location_repo, doctor_practice_schedule_repo
from app.schemas.common import Page
from app.schemas.doctor_practice import (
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
