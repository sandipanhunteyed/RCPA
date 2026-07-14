import csv
import io
import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.audit import AuditLog
from app.models.master import Territory
from app.models.reminder import Reminder, ReminderAssignment, ReminderDeliveryLog, ReminderRecipient, ReminderStatus
from app.models.user import Role, User
from app.schemas.reminder import (
    ReminderAssignmentIn,
    ReminderAuditRead,
    ReminderBulkActionResult,
    ReminderDeliveryLogRead,
    ReminderRecipientRead,
)
from app.services.audit_service import audit
from app.services.reminder_service import _can_edit_reminder, _can_manage_all, _replace_assignments, list_reminders_for_user, serialize_reminders


async def get_visible_reminder_or_404(db: AsyncSession, *, reminder_id: uuid.UUID, user: User) -> Reminder:
    reminder = await db.get(Reminder, reminder_id)
    if not reminder or reminder.company_id != user.company_id or reminder.is_deleted:
        raise HTTPException(404, 'Reminder not found')
    if _can_manage_all(user) or reminder.created_by_user_id == user.id:
        return reminder
    recipient = await db.scalar(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder.id, ReminderRecipient.user_id == user.id))
    if recipient:
        return reminder
    raise HTTPException(404, 'Reminder not found')


async def reopen_reminder(db: AsyncSession, *, user: User, reminder_id: uuid.UUID) -> Reminder:
    reminder = await get_visible_reminder_or_404(db, reminder_id=reminder_id, user=user)
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, 'Insufficient permissions')
    previous_status = reminder.status
    reminder.status = ReminderStatus.SCHEDULED.value
    reminder.cancelled_at = None
    reminder.completed_at = None
    recipients = list((await db.scalars(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder.id))).all())
    for recipient in recipients:
        recipient.delivery_status = 'pending'
        recipient.delivered_at = None
        recipient.acknowledged_at = None
        recipient.completed_at = None
        recipient.last_notification_id = None
    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'reopened', before={'status': previous_status}, after={'status': reminder.status})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def duplicate_reminder(db: AsyncSession, *, user: User, reminder_id: uuid.UUID) -> Reminder:
    source = await get_visible_reminder_or_404(db, reminder_id=reminder_id, user=user)
    if not _can_edit_reminder(user, source):
        raise HTTPException(403, 'Insufficient permissions')
    assignments = list((await db.scalars(select(ReminderAssignment).where(ReminderAssignment.reminder_id == source.id))).all())
    clone = Reminder(
        company_id=source.company_id,
        created_by_user_id=user.id,
        title=f'{source.title} (Copy)',
        description=source.description,
        category=source.category,
        priority=source.priority,
        start_at=source.start_at,
        due_at=source.due_at,
        timezone=source.timezone,
        recurrence_rule=source.recurrence_rule,
        recurrence_end_at=source.recurrence_end_at,
        status=ReminderStatus.DRAFT.value,
        requires_acknowledgement=source.requires_acknowledgement,
        action_url=source.action_url,
        delivery_channels=list(source.delivery_channels or []),
    )
    db.add(clone)
    await db.flush()
    assignment_inputs = [ReminderAssignmentIn(assignment_type=item.assignment_type, user_id=item.user_id, role_id=item.role_id, territory_id=item.territory_id) for item in assignments]
    await _replace_assignments(db, clone, assignment_inputs)
    await audit(db, user.company_id, user.id, 'reminder', clone.id, 'duplicated', after={'source_id': str(source.id), 'title': clone.title})
    await db.commit()
    await db.refresh(clone)
    return clone


async def list_recipients(db: AsyncSession, *, reminder_id: uuid.UUID, user: User) -> list[ReminderRecipientRead]:
    reminder = await get_visible_reminder_or_404(db, reminder_id=reminder_id, user=user)
    recipients = list((await db.scalars(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder.id).order_by(ReminderRecipient.created_at.asc()))).all())
    if not recipients:
        return []
    users = list((await db.scalars(select(User).where(User.id.in_([item.user_id for item in recipients])))).all())
    users_by_id = {row.id: row for row in users}
    role_ids = {row.role_id for row in users if row.role_id}
    territory_ids = {row.territory_id for row in users if row.territory_id}
    roles_by_id = {row.id: row for row in (await db.scalars(select(Role).where(Role.id.in_(list(role_ids))))).all()} if role_ids else {}
    territories_by_id = {row.id: row for row in (await db.scalars(select(Territory).where(Territory.id.in_(list(territory_ids))))).all()} if territory_ids else {}
    payload: list[ReminderRecipientRead] = []
    for row in recipients:
        user_row = users_by_id.get(row.user_id)
        territory = territories_by_id.get(user_row.territory_id) if user_row and user_row.territory_id else None
        role = roles_by_id.get(user_row.role_id) if user_row and user_row.role_id else None
        payload.append(ReminderRecipientRead(
            id=row.id,
            reminder_id=row.reminder_id,
            user_id=row.user_id,
            user_name=user_row.name if user_row else 'Unknown user',
            user_email=user_row.email if user_row else None,
            user_phone=user_row.phone if user_row else None,
            role_name=role.name if role else None,
            territory_name=(territory.area or territory.name) if territory else None,
            delivery_status=row.delivery_status,
            delivered_at=row.delivered_at,
            acknowledged_at=row.acknowledged_at,
            completed_at=row.completed_at,
            last_notification_id=row.last_notification_id,
            created_at=row.created_at,
            updated_at=row.updated_at,
        ))
    return payload


async def list_delivery_logs(db: AsyncSession, *, reminder_id: uuid.UUID, user: User) -> list[ReminderDeliveryLogRead]:
    reminder = await get_visible_reminder_or_404(db, reminder_id=reminder_id, user=user)
    rows = list((await db.scalars(select(ReminderDeliveryLog).where(ReminderDeliveryLog.reminder_id == reminder.id).order_by(ReminderDeliveryLog.scheduled_for.desc(), ReminderDeliveryLog.created_at.desc()))).all())
    if not rows:
        return []
    users = list((await db.scalars(select(User).where(User.id.in_([item.recipient_user_id for item in rows])))).all())
    users_by_id = {row.id: row for row in users}
    return [ReminderDeliveryLogRead(
        id=row.id,
        reminder_id=row.reminder_id,
        recipient_user_id=row.recipient_user_id,
        recipient_name=users_by_id[row.recipient_user_id].name if row.recipient_user_id in users_by_id else 'Unknown user',
        recipient_email=users_by_id[row.recipient_user_id].email if row.recipient_user_id in users_by_id else None,
        scheduled_for=row.scheduled_for,
        notification_id=row.notification_id,
        status=row.status,
        attempts=row.attempts,
        last_error=row.last_error,
        sent_at=row.sent_at,
        created_at=row.created_at,
        updated_at=row.updated_at,
    ) for row in rows]


async def list_audit_timeline(db: AsyncSession, *, reminder_id: uuid.UUID, user: User) -> list[ReminderAuditRead]:
    reminder = await get_visible_reminder_or_404(db, reminder_id=reminder_id, user=user)
    rows = list((await db.scalars(select(AuditLog).where(AuditLog.company_id == user.company_id, AuditLog.entity_type == 'reminder', AuditLog.entity_id == reminder.id).order_by(AuditLog.created_at.desc()).limit(200))).all())
    actor_ids = {row.actor_id for row in rows if row.actor_id}
    actors = {row.id: row.name for row in (await db.scalars(select(User).where(User.id.in_(list(actor_ids))))).all()} if actor_ids else {}
    return [ReminderAuditRead(id=str(row.id), action=row.action, actor_id=str(row.actor_id) if row.actor_id else None, actor_name=actors.get(row.actor_id) if row.actor_id else None, before=row.before, after=row.after, created_at=row.created_at.isoformat()) for row in rows]


async def bulk_cancel(db: AsyncSession, *, user: User, reminder_ids: list[uuid.UUID]) -> ReminderBulkActionResult:
    processed = 0
    skipped = 0
    for reminder_id in reminder_ids:
        reminder = await db.get(Reminder, reminder_id)
        if not reminder or reminder.company_id != user.company_id or reminder.is_deleted or not _can_edit_reminder(user, reminder):
            skipped += 1
            continue
        if reminder.status == ReminderStatus.CANCELLED.value:
            skipped += 1
            continue
        reminder.status = ReminderStatus.CANCELLED.value
        reminder.cancelled_at = utcnow()
        processed += 1
        await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'bulk_cancelled', after={'status': reminder.status})
    await db.commit()
    return ReminderBulkActionResult(processed=processed, skipped=skipped)


async def bulk_delete(db: AsyncSession, *, user: User, reminder_ids: list[uuid.UUID]) -> ReminderBulkActionResult:
    processed = 0
    skipped = 0
    for reminder_id in reminder_ids:
        reminder = await db.get(Reminder, reminder_id)
        if not reminder or reminder.company_id != user.company_id or reminder.is_deleted or not _can_edit_reminder(user, reminder):
            skipped += 1
            continue
        reminder.is_deleted = True
        processed += 1
        await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'bulk_deleted', before={'status': reminder.status})
    await db.commit()
    return ReminderBulkActionResult(processed=processed, skipped=skipped)


async def export_reminders_csv(db: AsyncSession, *, user: User, search: str | None, filters: dict[str, object] | None = None) -> bytes:
    visible, _ = await list_reminders_for_user(db, user=user, search=search, page=1, size=5000, filters=filters)
    headers = ['Title', 'Category', 'Priority', 'Due At', 'Recurrence', 'Audience', 'Created By', 'Status', 'Assigned', 'Delivered', 'Acknowledged', 'Completed', 'Failed', 'Pending', 'Overdue']
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    for item in visible:
        writer.writerow([item.title, item.category, item.priority, item.due_at.isoformat(), item.recurrence_rule or 'One time', item.audience_summary.label, item.created_by_name or '', item.status, item.recipient_progress.total, item.recipient_progress.delivered, item.recipient_progress.acknowledged, item.recipient_progress.completed, item.recipient_progress.failed, item.recipient_progress.pending, item.recipient_progress.overdue])
    await audit(db, user.company_id, user.id, 'reminder', None, 'exported', after={'count': len(visible)})
    await db.commit()
    return ('﻿' + buffer.getvalue()).encode('utf-8')
