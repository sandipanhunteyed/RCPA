import uuid
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.models.master import Doctor, Hospital, Retailer, Territory
from app.models.user import User
from app.repositories.doctor_practice import doctor_practice_location_repo, doctor_practice_schedule_repo
from app.schemas.notification import NotificationCreate
from app.services.notification_service import notification_service


async def _company_scoped_or_404(db: AsyncSession, model: type, company_id: uuid.UUID, value: Any, label: str) -> Any:
    row = await db.scalar(select(model).where(model.id == value, model.company_id == company_id, model.is_deleted.is_(False)))
    if not row:
        raise HTTPException(404, f"{label} not found for this company")
    return row


async def validate_practice_location_payload(db: AsyncSession, user: User, payload: dict[str, Any]) -> None:
    """Guards company scoping for every FK on a practice location and, critically, ensures
    doctor_id always resolves to an existing doctor in this company so a bad reference can
    never be mistaken for a reason to create a duplicate doctor."""
    doctor_id = payload.get("doctor_id")
    if not doctor_id:
        raise HTTPException(422, "doctor_id is required")
    await _company_scoped_or_404(db, Doctor, user.company_id, doctor_id, "Doctor")
    for field_name, model, label in (
        ("hospital_id", Hospital, "Hospital"),
        ("retailer_id", Retailer, "Retailer"),
        ("territory_id", Territory, "Territory"),
    ):
        value = payload.get(field_name)
        if value:
            await _company_scoped_or_404(db, model, user.company_id, value, label)


async def validate_schedule_payload(db: AsyncSession, user: User, payload: dict[str, Any]) -> None:
    location_id = payload.get("practice_location_id")
    if not location_id:
        raise HTTPException(422, "practice_location_id is required")
    await _company_scoped_or_404(db, DoctorPracticeLocation, user.company_id, location_id, "Practice location")


async def list_locations_for_doctor(
    db: AsyncSession, user: User, doctor_id: uuid.UUID, *, search: str | None, page: int, size: int, is_active: bool | None
) -> tuple[list[DoctorPracticeLocation], int]:
    await _company_scoped_or_404(db, Doctor, user.company_id, doctor_id, "Doctor")
    return await doctor_practice_location_repo.list(db, user.company_id, search, page, size, "created_at", {"doctor_id": doctor_id, "is_active": is_active})


async def list_schedules_for_location(
    db: AsyncSession, user: User, practice_location_id: uuid.UUID, *, search: str | None, page: int, size: int, is_active: bool | None
) -> tuple[list[DoctorPracticeSchedule], int]:
    await _company_scoped_or_404(db, DoctorPracticeLocation, user.company_id, practice_location_id, "Practice location")
    return await doctor_practice_schedule_repo.list(
        db, user.company_id, search, page, size, "day_of_week", {"practice_location_id": practice_location_id, "is_active": is_active}
    )


async def notify_practice_location_added(db: AsyncSession, user: User, location: DoctorPracticeLocation) -> None:
    doctor = await db.get(Doctor, location.doctor_id)
    doctor_name = doctor.name if doctor else "A doctor"
    await notification_service.notify_managers_for_company(
        db,
        company_id=user.company_id,
        subject_user=user,
        payload_builder=lambda recipient: NotificationCreate(
            recipient_user_id=recipient.id,
            type="doctor_practice_location_added",
            title="New doctor practice location added",
            message=f"{doctor_name} now has a new practice location on record.",
            severity="info",
            entity_type="doctor_practice_location",
            entity_id=location.id,
            action_url="/admin/masters?tab=doctors",
        ),
    )


async def notify_schedule_added(db: AsyncSession, user: User, schedule: DoctorPracticeSchedule) -> None:
    location = await db.get(DoctorPracticeLocation, schedule.practice_location_id)
    doctor = await db.get(Doctor, location.doctor_id) if location else None
    doctor_name = doctor.name if doctor else "A doctor"
    await notification_service.notify_managers_for_company(
        db,
        company_id=user.company_id,
        subject_user=user,
        payload_builder=lambda recipient: NotificationCreate(
            recipient_user_id=recipient.id,
            type="doctor_practice_schedule_added",
            title="New doctor practice schedule added",
            message=f"A new visiting schedule was recorded for {doctor_name}.",
            severity="info",
            entity_type="doctor_practice_schedule",
            entity_id=schedule.id,
            action_url="/admin/masters?tab=doctors",
        ),
    )
