import uuid
from datetime import date as date_type, time
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.attendance import Attendance, AttendanceStatus
from app.models.user import Company, RoleCode, User
from app.schemas.attendance import AttendanceMarkRequest, AttendancePunchRequest
from app.services import geo_service
from app.services.audit_service import audit
from app.services.device_lock_service import verify_and_bind_device_imei
from app.services.organization_service import visible_user_ids

DISPLAY_TZ = ZoneInfo("Asia/Kolkata")
LATE_THRESHOLD = time(10, 0)
MIN_HOURS_FOR_FULL_DAY = Decimal("4.0")
ADMIN_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}


def _today_local() -> date_type:
    return utcnow().astimezone(DISPLAY_TZ).date()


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


async def _get_today_record(db: AsyncSession, actor: User) -> Attendance | None:
    return await db.scalar(
        select(Attendance).where(
            Attendance.company_id == actor.company_id,
            Attendance.user_id == actor.id,
            Attendance.attendance_date == _today_local(),
        )
    )


def _parse_lock_time(value: str | None) -> time:
    raw = (value or "10:30").strip()
    try:
        hh, mm = raw.split(":", 1)
        return time(int(hh), int(mm))
    except Exception:
        return time(10, 30)


async def get_lock_settings(db: AsyncSession, actor: User) -> dict[str, Any]:
    company = await db.scalar(select(Company).where(Company.id == actor.company_id))
    enabled = bool(getattr(company, "attendance_lock_enabled", True)) if company else True
    lock_time_str = (getattr(company, "attendance_lock_time", None) or "10:30") if company else "10:30"
    local_now = utcnow().astimezone(DISPLAY_TZ).time()
    cutoff = _parse_lock_time(lock_time_str)
    return {
        "attendance_lock_enabled": enabled,
        "attendance_lock_time": f"{cutoff.hour:02d}:{cutoff.minute:02d}",
        "current_local_time": f"{local_now.hour:02d}:{local_now.minute:02d}",
        "is_currently_locked": enabled and (local_now > cutoff),
        "office_start_time": (getattr(company, "office_start_time", None) or "10:30") if company else "10:30",
        "office_end_time": (getattr(company, "office_end_time", None) or "19:00") if company else "19:00",
        "saturday_end_time": (getattr(company, "saturday_end_time", None) or "17:00") if company else "17:00",
        "grace_late_minutes": int(getattr(company, "grace_late_minutes", 10) or 10) if company else 10,
        "grace_early_minutes": int(getattr(company, "grace_early_minutes", 10) or 10) if company else 10,
        "weekly_off_day": (getattr(company, "weekly_off_day", None) or "sun") if company else "sun",
    }


def _fmt_hhmm(val: str, label: str) -> str:
    try:
        hh, mm = val.strip().split(":", 1)
        t = time(int(hh), int(mm))
        return f"{t.hour:02d}:{t.minute:02d}"
    except Exception as exc:
        raise HTTPException(422, f"Invalid {label} format. Use HH:MM (24-hour)") from exc


async def update_lock_settings(
    db: AsyncSession,
    actor: User,
    *,
    enabled: bool,
    lock_time: str,
    office_start_time: str | None = None,
    office_end_time: str | None = None,
    saturday_end_time: str | None = None,
    grace_late_minutes: int | None = None,
    grace_early_minutes: int | None = None,
    weekly_off_day: str | None = None,
    request: Request | None = None,
) -> dict[str, Any]:
    formatted = _fmt_hhmm(lock_time, "lock time")
    company = await db.scalar(select(Company).where(Company.id == actor.company_id))
    if not company:
        raise HTTPException(404, "Company not found")
    company.attendance_lock_enabled = enabled
    company.attendance_lock_time = formatted
    if office_start_time is not None:
        company.office_start_time = _fmt_hhmm(office_start_time, "office start time")
    if office_end_time is not None:
        company.office_end_time = _fmt_hhmm(office_end_time, "office end time")
    if saturday_end_time is not None:
        company.saturday_end_time = _fmt_hhmm(saturday_end_time, "saturday end time")
    if grace_late_minutes is not None:
        company.grace_late_minutes = max(0, min(120, int(grace_late_minutes)))
    if grace_early_minutes is not None:
        company.grace_early_minutes = max(0, min(120, int(grace_early_minutes)))
    if weekly_off_day is not None:
        company.weekly_off_day = weekly_off_day.strip().lower()[:12] or "sun"
    await audit(db, actor.company_id, actor.id, "company", company.id, "attendance.lock_settings_updated", after={"enabled": enabled, "lock_time": formatted}, request=request)
    await db.commit()
    return await get_lock_settings(db, actor)


async def unlock_attendance_for_user(db: AsyncSession, actor: User, *, user_id: uuid.UUID, attendance_date: date_type | None, remarks: str | None, request: Request | None = None) -> Attendance:
    target_date = attendance_date or _today_local()
    target_user = await db.scalar(select(User).where(User.id == user_id, User.company_id == actor.company_id, User.is_deleted.is_(False)))
    if not target_user:
        raise HTTPException(404, "User not found")
    record = await db.scalar(
        select(Attendance).where(Attendance.company_id == actor.company_id, Attendance.user_id == user_id, Attendance.attendance_date == target_date)
    )
    if record is None:
        record = Attendance(company_id=actor.company_id, user_id=user_id, attendance_date=target_date, status=AttendanceStatus.ABSENT.value)
        db.add(record)
        await db.flush()
    record.lock_overridden = True
    record.marked_by_user_id = actor.id
    if remarks:
        record.remarks = remarks
    await audit(db, actor.company_id, actor.id, "attendance", record.id, "attendance.unlocked", after={"user_id": str(user_id), "attendance_date": str(target_date)}, request=request)
    await db.commit()
    await db.refresh(record)
    return record


async def punch_in(db: AsyncSession, actor: User, data: AttendancePunchRequest, request: Request | None = None) -> Attendance:
    await verify_and_bind_device_imei(db, actor, request)
    record = await _get_today_record(db, actor)
    if record is not None and record.punch_in_at is not None:
        raise HTTPException(422, "You have already punched in today")

    now = utcnow()
    lock_info = await get_lock_settings(db, actor)
    if lock_info["is_currently_locked"] and not (record is not None and record.lock_overridden):
        raise HTTPException(422, f"Attendance is locked after {lock_info['attendance_lock_time']} IST. Contact admin to unlock.")

    latitude, longitude, accuracy, source, permission_state = _validate_gps_fields(
        latitude=data.latitude, longitude=data.longitude, accuracy_meters=data.accuracy_meters, location_source=data.location_source, permission_state=data.permission_state
    )

    if record is None:
        record = Attendance(company_id=actor.company_id, user_id=actor.id, attendance_date=_today_local(), status=AttendanceStatus.PRESENT.value)
        db.add(record)
        await db.flush()

    record.punch_in_at = now
    record.punch_in_latitude = Decimal(str(latitude))
    record.punch_in_longitude = Decimal(str(longitude))
    record.punch_in_accuracy_meters = Decimal(str(accuracy))
    record.punch_in_location_source = source
    record.punch_in_permission_state = permission_state
    incoming_imei = (request.headers.get("X-Device-IMEI") or "").strip() if request else ""
    record.punch_in_device_imei = (incoming_imei or getattr(actor, "registered_device_imei", None) or None)
    record.status = AttendanceStatus.PRESENT.value
    record.is_late = now.astimezone(DISPLAY_TZ).time() > LATE_THRESHOLD

    await audit(db, actor.company_id, actor.id, "attendance", record.id, "attendance.punched_in", after={"attendance_date": str(record.attendance_date), "is_late": record.is_late}, request=request)
    await db.commit()
    await db.refresh(record)
    return record


async def punch_out(db: AsyncSession, actor: User, data: AttendancePunchRequest, request: Request | None = None) -> Attendance:
    await verify_and_bind_device_imei(db, actor, request)
    record = await _get_today_record(db, actor)
    if record is None or record.punch_in_at is None:
        raise HTTPException(422, "You must punch in before punching out")
    if record.punch_out_at is not None:
        raise HTTPException(422, "You have already punched out today")

    latitude, longitude, accuracy, source, permission_state = _validate_gps_fields(
        latitude=data.latitude, longitude=data.longitude, accuracy_meters=data.accuracy_meters, location_source=data.location_source, permission_state=data.permission_state
    )
    now = utcnow()

    record.punch_out_at = now
    record.punch_out_latitude = Decimal(str(latitude))
    record.punch_out_longitude = Decimal(str(longitude))
    record.punch_out_accuracy_meters = Decimal(str(accuracy))
    record.punch_out_location_source = source
    record.punch_out_permission_state = permission_state
    incoming_imei = (request.headers.get("X-Device-IMEI") or "").strip() if request else ""
    record.punch_out_device_imei = (incoming_imei or getattr(actor, "registered_device_imei", None) or None)

    elapsed_hours = Decimal(str(round((now - record.punch_in_at).total_seconds() / 3600, 2)))
    record.total_hours = elapsed_hours
    record.status = AttendanceStatus.HALF_DAY.value if elapsed_hours < MIN_HOURS_FOR_FULL_DAY else AttendanceStatus.PRESENT.value

    await audit(db, actor.company_id, actor.id, "attendance", record.id, "attendance.punched_out", after={"total_hours": str(elapsed_hours), "status": record.status}, request=request)
    await db.commit()
    await db.refresh(record)
    return record


async def get_my_attendance(db: AsyncSession, actor: User, *, date_from: date_type | None, date_to: date_type | None, page: int, size: int) -> tuple[list[Attendance], int]:
    conditions = [Attendance.company_id == actor.company_id, Attendance.user_id == actor.id]
    if date_from:
        conditions.append(Attendance.attendance_date >= date_from)
    if date_to:
        conditions.append(Attendance.attendance_date <= date_to)
    total = int((await db.scalar(select(func.count()).select_from(Attendance).where(*conditions))) or 0)
    rows = list((await db.scalars(select(Attendance).where(*conditions).order_by(Attendance.attendance_date.desc()).offset((page - 1) * size).limit(size))).all())
    return rows, total


async def list_attendance(
    db: AsyncSession,
    actor: User,
    *,
    user_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    status: str | None,
    date_from: date_type | None,
    date_to: date_type | None,
    page: int,
    size: int,
) -> tuple[list[Attendance], int]:
    conditions = [Attendance.company_id == actor.company_id]
    if actor.role.code not in ADMIN_ROLES:
        scope = await visible_user_ids(db, actor)
        if scope is not None:
            if not scope:
                return [], 0
            conditions.append(Attendance.user_id.in_(scope))
    if user_id:
        conditions.append(Attendance.user_id == user_id)
    if territory_id:
        conditions.append(Attendance.user_id.in_(select(User.id).where(User.territory_id == territory_id)))
    if status:
        conditions.append(Attendance.status == status)
    if date_from:
        conditions.append(Attendance.attendance_date >= date_from)
    if date_to:
        conditions.append(Attendance.attendance_date <= date_to)

    total = int((await db.scalar(select(func.count()).select_from(Attendance).where(*conditions))) or 0)
    rows = list(
        (await db.scalars(select(Attendance).where(*conditions).order_by(Attendance.attendance_date.desc()).offset((page - 1) * size).limit(size))).all()
    )
    return rows, total


async def get_attendance_summary(db: AsyncSession, actor: User, *, target_date: date_type) -> dict[str, Any]:
    conditions = [Attendance.company_id == actor.company_id, Attendance.attendance_date == target_date]
    user_conditions = [User.company_id == actor.company_id, User.is_deleted.is_(False)]
    if actor.role.code not in ADMIN_ROLES:
        scope = await visible_user_ids(db, actor)
        if scope is not None:
            if not scope:
                return {"date": target_date, "present": 0, "half_day": 0, "on_leave": 0, "absent": 0, "late": 0, "scoped_employees": 0}
            conditions.append(Attendance.user_id.in_(scope))
            user_conditions.append(User.id.in_(scope))

    rows = list((await db.scalars(select(Attendance).where(*conditions))).all())
    scoped_employees = int((await db.scalar(select(func.count()).select_from(User).where(*user_conditions))) or 0)
    return {
        "date": target_date,
        "present": sum(1 for row in rows if row.status == AttendanceStatus.PRESENT.value),
        "half_day": sum(1 for row in rows if row.status == AttendanceStatus.HALF_DAY.value),
        "on_leave": sum(1 for row in rows if row.status == AttendanceStatus.ON_LEAVE.value),
        "absent": sum(1 for row in rows if row.status == AttendanceStatus.ABSENT.value),
        "late": sum(1 for row in rows if row.is_late),
        "scoped_employees": scoped_employees,
    }


async def mark_attendance(db: AsyncSession, actor: User, data: AttendanceMarkRequest, request: Request | None = None) -> Attendance:
    target_user = await db.scalar(select(User).where(User.id == data.user_id, User.company_id == actor.company_id, User.is_deleted.is_(False)))
    if not target_user:
        raise HTTPException(404, "User not found")

    record = await db.scalar(
        select(Attendance).where(Attendance.company_id == actor.company_id, Attendance.user_id == data.user_id, Attendance.attendance_date == data.attendance_date)
    )
    if record is None:
        record = Attendance(company_id=actor.company_id, user_id=data.user_id, attendance_date=data.attendance_date)
        db.add(record)
        await db.flush()

    record.status = data.status
    record.remarks = data.remarks
    record.marked_by_user_id = actor.id

    await audit(db, actor.company_id, actor.id, "attendance", record.id, "attendance.marked", after={"user_id": str(data.user_id), "attendance_date": str(data.attendance_date), "status": data.status}, request=request)
    await db.commit()
    await db.refresh(record)
    return record
