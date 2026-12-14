import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.models.attendance import Attendance
from app.models.user import User
from app.schemas.attendance import (
    AttendanceLockSettings,
    AttendanceLockUpdateRequest,
    AttendanceMarkRequest,
    AttendancePunchRequest,
    AttendanceRead,
    AttendanceSummary,
    AttendanceUnlockRequest,
)
from app.schemas.common import Page
from app.services.attendance_service import (
    get_attendance_summary,
    get_lock_settings,
    get_my_attendance,
    list_attendance,
    mark_attendance,
    punch_in,
    punch_out,
    unlock_attendance_for_user,
    update_lock_settings,
)

router = APIRouter(prefix="/attendance", tags=["attendance"])


@router.post("/punch-in", response_model=AttendanceRead)
async def punch_in_route(data: AttendancePunchRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Attendance:
    return await punch_in(db, user, data, request=request)


@router.post("/punch-out", response_model=AttendanceRead)
async def punch_out_route(data: AttendancePunchRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Attendance:
    return await punch_out(db, user, data, request=request)


@router.get("/me", response_model=Page)
async def my_attendance_route(
    date_from: date_type | None = None,
    date_to: date_type | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(31, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    items, total = await get_my_attendance(db, user, date_from=date_from, date_to=date_to, page=page, size=size)
    return Page(items=[AttendanceRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.get("", response_model=Page)
async def list_attendance_route(
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date_type | None = None,
    date_to: date_type | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.view")),
) -> Page:
    items, total = await list_attendance(db, user, user_id=user_id, territory_id=territory_id, status=status, date_from=date_from, date_to=date_to, page=page, size=size)
    return Page(items=[AttendanceRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.get("/summary", response_model=AttendanceSummary)
async def attendance_summary_route(
    target_date: date_type = Query(alias="date"),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.view")),
) -> AttendanceSummary:
    summary = await get_attendance_summary(db, user, target_date=target_date)
    return AttendanceSummary(**summary)


@router.post("/mark", response_model=AttendanceRead)
async def mark_attendance_route(data: AttendanceMarkRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("attendance.manage"))) -> Attendance:
    return await mark_attendance(db, user, data, request=request)


@router.get("/lock-settings", response_model=AttendanceLockSettings)
async def get_lock_settings_route(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> AttendanceLockSettings:
    return AttendanceLockSettings(**(await get_lock_settings(db, user)))


@router.put("/lock-settings", response_model=AttendanceLockSettings)
async def update_lock_settings_route(
    data: AttendanceLockUpdateRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> AttendanceLockSettings:
    return AttendanceLockSettings(
        **(
            await update_lock_settings(
                db,
                user,
                enabled=data.attendance_lock_enabled,
                lock_time=data.attendance_lock_time,
                office_start_time=data.office_start_time,
                office_end_time=data.office_end_time,
                saturday_end_time=data.saturday_end_time,
                grace_late_minutes=data.grace_late_minutes,
                grace_early_minutes=data.grace_early_minutes,
                weekly_off_day=data.weekly_off_day,
                request=request,
            )
        )
    )


@router.post("/unlock", response_model=AttendanceRead)
async def unlock_attendance_route(
    data: AttendanceUnlockRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> Attendance:
    return await unlock_attendance_for_user(db, user, user_id=data.user_id, attendance_date=data.attendance_date, remarks=data.remarks, request=request)
