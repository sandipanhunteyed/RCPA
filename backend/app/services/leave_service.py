import uuid
from datetime import date as date_type, timedelta

from fastapi import HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.attendance import Attendance, AttendanceStatus
from app.models.leave import LeaveRequest, LeaveRequestStatus, LeaveType
from app.models.user import RoleCode, User
from app.schemas.leave import LeaveBalanceItem, LeaveBalanceRead, LeaveRequestCreate
from app.schemas.notification import NotificationCreate
from app.services.audit_service import audit
from app.services.notification_service import notification_service
from app.services.organization_service import visible_user_ids

ADMIN_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}


def _is_admin(actor: User) -> bool:
    return actor.role.code in ADMIN_ROLES


def _assert_can_review(actor: User, target_user: User) -> None:
    if _is_admin(actor):
        return
    if target_user.manager_id == actor.id:
        return
    raise HTTPException(403, "You can only review leave requests from your direct reports")


async def _get_request(db: AsyncSession, company_id: uuid.UUID, request_id: uuid.UUID) -> LeaveRequest:
    row = await db.scalar(select(LeaveRequest).where(LeaveRequest.id == request_id, LeaveRequest.company_id == company_id))
    if not row:
        raise HTTPException(404, "Leave request not found")
    return row


async def create_leave_request(db: AsyncSession, actor: User, data: LeaveRequestCreate, request: Request | None = None) -> LeaveRequest:
    if data.end_date < data.start_date:
        raise HTTPException(422, "End date cannot be before start date")
    leave_type = await db.scalar(
        select(LeaveType).where(LeaveType.id == data.leave_type_id, LeaveType.company_id == actor.company_id, LeaveType.is_deleted.is_(False))
    )
    if not leave_type:
        raise HTTPException(404, "Leave type not found")
    total_days = (data.end_date - data.start_date).days + 1

    row = LeaveRequest(
        company_id=actor.company_id,
        user_id=actor.id,
        leave_type_id=data.leave_type_id,
        start_date=data.start_date,
        end_date=data.end_date,
        total_days=total_days,
        reason=data.reason,
        status=LeaveRequestStatus.PENDING.value,
    )
    db.add(row)
    await db.flush()
    await audit(
        db, actor.company_id, actor.id, "leave_request", row.id, "leave_request.submitted",
        after={"start_date": str(row.start_date), "end_date": str(row.end_date), "leave_type": leave_type.name},
        request=request, entity_label=f"{leave_type.name} ({row.start_date} to {row.end_date})",
    )
    await db.commit()
    await db.refresh(row)

    def _payload(user: User) -> NotificationCreate:
        return NotificationCreate(
            recipient_user_id=user.id,
            type="leave_request_submitted",
            title="Leave request submitted",
            message=f"{actor.name} requested {leave_type.name} leave from {row.start_date} to {row.end_date}.",
            severity="info",
            entity_type="leave_request",
            entity_id=row.id,
            action_url="/admin/leave-requests",
        )

    await notification_service.notify_managers_for_company(db, company_id=actor.company_id, subject_user=actor, payload_builder=_payload)
    await db.commit()
    return row


async def list_my_leave_requests(db: AsyncSession, actor: User, *, status: str | None, page: int, size: int) -> tuple[list[LeaveRequest], int]:
    conditions = [LeaveRequest.company_id == actor.company_id, LeaveRequest.user_id == actor.id]
    if status:
        conditions.append(LeaveRequest.status == status)
    total = int((await db.scalar(select(func.count()).select_from(LeaveRequest).where(*conditions))) or 0)
    rows = list(
        (await db.scalars(select(LeaveRequest).where(*conditions).order_by(LeaveRequest.start_date.desc()).offset((page - 1) * size).limit(size))).all()
    )
    return rows, total


async def list_leave_requests(
    db: AsyncSession,
    actor: User,
    *,
    user_id: uuid.UUID | None,
    status: str | None,
    date_from: date_type | None,
    date_to: date_type | None,
    page: int,
    size: int,
) -> tuple[list[LeaveRequest], int]:
    conditions = [LeaveRequest.company_id == actor.company_id]
    scope = await visible_user_ids(db, actor)
    if scope is not None:
        if not scope:
            return [], 0
        conditions.append(LeaveRequest.user_id.in_(scope))
    if user_id:
        conditions.append(LeaveRequest.user_id == user_id)
    if status:
        conditions.append(LeaveRequest.status == status)
    if date_from:
        conditions.append(LeaveRequest.end_date >= date_from)
    if date_to:
        conditions.append(LeaveRequest.start_date <= date_to)

    total = int((await db.scalar(select(func.count()).select_from(LeaveRequest).where(*conditions))) or 0)
    rows = list(
        (await db.scalars(select(LeaveRequest).where(*conditions).order_by(LeaveRequest.start_date.desc()).offset((page - 1) * size).limit(size))).all()
    )
    return rows, total


async def approve_leave_request(db: AsyncSession, actor: User, request_id: uuid.UUID, remarks: str | None, request: Request | None = None) -> LeaveRequest:
    row = await _get_request(db, actor.company_id, request_id)
    if row.status != LeaveRequestStatus.PENDING.value:
        raise HTTPException(422, f"Cannot approve a leave request that is '{row.status}'")
    target_user = await db.get(User, row.user_id)
    if not target_user:
        raise HTTPException(404, "Requester not found")
    _assert_can_review(actor, target_user)

    before_status = row.status
    row.status = LeaveRequestStatus.APPROVED.value
    row.reviewer_user_id = actor.id
    row.review_remarks = remarks
    row.reviewed_at = utcnow()

    leave_type_name = row.leave_type.name if row.leave_type else "Leave"
    current = row.start_date
    while current <= row.end_date:
        attendance = await db.scalar(
            select(Attendance).where(Attendance.company_id == row.company_id, Attendance.user_id == row.user_id, Attendance.attendance_date == current)
        )
        if attendance is None:
            attendance = Attendance(company_id=row.company_id, user_id=row.user_id, attendance_date=current)
            db.add(attendance)
            await db.flush()
        attendance.status = AttendanceStatus.ON_LEAVE.value
        attendance.leave_request_id = row.id
        attendance.marked_by_user_id = actor.id
        attendance.remarks = f"Auto-marked from approved {leave_type_name} request"
        current += timedelta(days=1)

    await audit(
        db, actor.company_id, actor.id, "leave_request", row.id, "leave_request.approved",
        before={"status": before_status}, after={"status": row.status}, request=request,
        entity_label=f"{row.start_date} to {row.end_date}",
    )
    await db.commit()
    await db.refresh(row)

    notification = await notification_service.create_notification(
        db, company_id=row.company_id,
        payload=NotificationCreate(
            recipient_user_id=row.user_id, type="leave_request_approved", title="Leave request approved",
            message=f"Your leave from {row.start_date} to {row.end_date} was approved.", severity="info",
            entity_type="leave_request", entity_id=row.id, action_url="/leave-requests",
        ),
    )
    await notification_service.enqueue_channels(db, company_id=row.company_id, notification=notification, user_id=row.user_id)
    await db.commit()
    return row


async def reject_leave_request(db: AsyncSession, actor: User, request_id: uuid.UUID, remarks: str | None, request: Request | None = None) -> LeaveRequest:
    row = await _get_request(db, actor.company_id, request_id)
    if row.status != LeaveRequestStatus.PENDING.value:
        raise HTTPException(422, f"Cannot reject a leave request that is '{row.status}'")
    target_user = await db.get(User, row.user_id)
    if not target_user:
        raise HTTPException(404, "Requester not found")
    _assert_can_review(actor, target_user)
    if not remarks:
        raise HTTPException(422, "A reason is required to reject a leave request")

    row.status = LeaveRequestStatus.REJECTED.value
    row.reviewer_user_id = actor.id
    row.review_remarks = remarks
    row.reviewed_at = utcnow()

    await audit(
        db, actor.company_id, actor.id, "leave_request", row.id, "leave_request.rejected",
        after={"status": row.status, "remarks": remarks}, request=request, entity_label=f"{row.start_date} to {row.end_date}",
    )
    await db.commit()
    await db.refresh(row)

    notification = await notification_service.create_notification(
        db, company_id=row.company_id,
        payload=NotificationCreate(
            recipient_user_id=row.user_id, type="leave_request_rejected", title="Leave request rejected",
            message=f"Your leave from {row.start_date} to {row.end_date} was rejected: {remarks}", severity="warning",
            entity_type="leave_request", entity_id=row.id, action_url="/leave-requests",
        ),
    )
    await notification_service.enqueue_channels(db, company_id=row.company_id, notification=notification, user_id=row.user_id)
    await db.commit()
    return row


async def cancel_leave_request(db: AsyncSession, actor: User, request_id: uuid.UUID, request: Request | None = None) -> LeaveRequest:
    row = await _get_request(db, actor.company_id, request_id)
    if row.status in {LeaveRequestStatus.CANCELLED.value, LeaveRequestStatus.REJECTED.value}:
        raise HTTPException(422, f"Leave request is already '{row.status}'")

    is_owner = row.user_id == actor.id
    if not (is_owner and row.status == LeaveRequestStatus.PENDING.value):
        target_user = await db.get(User, row.user_id)
        if not target_user:
            raise HTTPException(404, "Requester not found")
        _assert_can_review(actor, target_user)

    was_approved = row.status == LeaveRequestStatus.APPROVED.value
    before_status = row.status
    row.status = LeaveRequestStatus.CANCELLED.value

    if was_approved:
        attendance_rows = list((await db.scalars(select(Attendance).where(Attendance.leave_request_id == row.id))).all())
        for attendance_row in attendance_rows:
            if attendance_row.punch_in_at is None:
                await db.delete(attendance_row)
            else:
                attendance_row.leave_request_id = None
                attendance_row.status = AttendanceStatus.PRESENT.value

    await audit(
        db, actor.company_id, actor.id, "leave_request", row.id, "leave_request.cancelled",
        before={"status": before_status}, after={"status": row.status}, request=request,
        entity_label=f"{row.start_date} to {row.end_date}",
    )
    await db.commit()
    await db.refresh(row)
    return row


async def get_leave_balance(db: AsyncSession, actor: User, year: int) -> LeaveBalanceRead:
    types = list(
        (await db.scalars(select(LeaveType).where(LeaveType.company_id == actor.company_id, LeaveType.is_active.is_(True), LeaveType.is_deleted.is_(False)))).all()
    )
    year_start = date_type(year, 1, 1)
    year_end = date_type(year, 12, 31)
    balances: list[LeaveBalanceItem] = []
    for leave_type in types:
        used = int(
            (
                await db.scalar(
                    select(func.coalesce(func.sum(LeaveRequest.total_days), 0)).where(
                        LeaveRequest.company_id == actor.company_id,
                        LeaveRequest.user_id == actor.id,
                        LeaveRequest.leave_type_id == leave_type.id,
                        LeaveRequest.status == LeaveRequestStatus.APPROVED.value,
                        LeaveRequest.start_date >= year_start,
                        LeaveRequest.start_date <= year_end,
                    )
                )
            )
            or 0
        )
        balances.append(
            LeaveBalanceItem(
                leave_type_id=leave_type.id,
                leave_type_name=leave_type.name,
                annual_quota_days=leave_type.annual_quota_days,
                used_days=used,
                remaining_days=leave_type.annual_quota_days - used,
            )
        )
    return LeaveBalanceRead(year=year, balances=balances)
