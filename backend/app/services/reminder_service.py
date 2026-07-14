import logging
import uuid
from collections import defaultdict
from datetime import timedelta, timezone
from zoneinfo import ZoneInfo

from app.models.audit import AuditLog

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.master import Territory
from app.models.reminder import (
    Reminder,
    ReminderAssignment,
    ReminderAssignmentType,
    ReminderDeliveryLog,
    ReminderDeliveryStatus,
    ReminderRecipient,
    ReminderStatus,
)
from app.models.user import Role, User
from app.repositories.reminders import reminder_repo
from app.schemas.notification import NotificationCreate
from app.schemas.reminder import (
    ReminderAssignmentIn,
    ReminderAudienceSummary,
    ReminderCreate,
    ReminderRead,
    ReminderRecipientProgress,
    ReminderSummary,
    ReminderUpdate,
)
from app.services.audit_service import audit
from app.services.notification_service import notification_service

logger = logging.getLogger(__name__)


def _as_utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _can_manage_all(user: User) -> bool:
    permission_codes = {permission.code for permission in user.role.permissions}
    return user.role.code == "super_admin" or "reminders.manage" in permission_codes


def _can_edit_reminder(user: User, reminder: Reminder) -> bool:
    if _can_manage_all(user):
        return True
    permission_codes = {permission.code for permission in user.role.permissions}
    return "reminders.edit" in permission_codes and reminder.created_by_user_id == user.id


async def _validate_assignments(db: AsyncSession, company_id: uuid.UUID, assignments: list[ReminderAssignmentIn]) -> None:
    user_ids = [item.user_id for item in assignments if item.assignment_type == ReminderAssignmentType.USER and item.user_id]
    role_ids = [item.role_id for item in assignments if item.assignment_type == ReminderAssignmentType.ROLE and item.role_id]
    territory_ids = [item.territory_id for item in assignments if item.assignment_type == ReminderAssignmentType.TERRITORY and item.territory_id]

    if any(item.assignment_type == ReminderAssignmentType.USER and not item.user_id for item in assignments):
        raise HTTPException(422, "User assignment requires a user")
    if any(item.assignment_type == ReminderAssignmentType.ROLE and not item.role_id for item in assignments):
        raise HTTPException(422, "Role assignment requires a role")
    if any(item.assignment_type == ReminderAssignmentType.TERRITORY and not item.territory_id for item in assignments):
        raise HTTPException(422, "Territory assignment requires a territory")

    if user_ids:
        count = await db.scalar(select(func.count()).select_from(User).where(User.company_id == company_id, User.id.in_(user_ids), User.is_deleted.is_(False), User.is_active.is_(True)))
        if count != len(set(user_ids)):
            raise HTTPException(422, "One or more assigned users are outside the current company")
    if role_ids:
        count = await db.scalar(select(func.count()).select_from(Role).where(Role.company_id == company_id, Role.id.in_(role_ids), Role.is_deleted.is_(False), Role.is_active.is_(True)))
        if count != len(set(role_ids)):
            raise HTTPException(422, "One or more assigned roles are outside the current company")
    if territory_ids:
        count = await db.scalar(select(func.count()).select_from(Territory).where(Territory.company_id == company_id, Territory.id.in_(territory_ids), Territory.is_deleted.is_(False), Territory.is_active.is_(True)))
        if count != len(set(territory_ids)):
            raise HTTPException(422, "One or more assigned territories are outside the current company")


def _validate_schedule(start_at, due_at, recurrence_end_at) -> None:
    if start_at and due_at < start_at:
        raise HTTPException(422, "Due date cannot be before the start date")
    if recurrence_end_at and recurrence_end_at < due_at:
        raise HTTPException(422, "Recurrence end cannot be before the due date")


async def _resolve_assignment_user_ids(db: AsyncSession, company_id: uuid.UUID, assignments: list[ReminderAssignmentIn]) -> list[uuid.UUID]:
    user_ids: set[uuid.UUID] = set()
    if any(item.assignment_type == ReminderAssignmentType.ALL_COMPANY_USERS for item in assignments):
        rows = await db.scalars(select(User.id).where(User.company_id == company_id, User.is_deleted.is_(False), User.is_active.is_(True)))
        return sorted(set(rows.all()), key=str)

    direct_user_ids = {item.user_id for item in assignments if item.assignment_type == ReminderAssignmentType.USER and item.user_id}
    if direct_user_ids:
        user_ids.update(direct_user_ids)

    role_ids = {item.role_id for item in assignments if item.assignment_type == ReminderAssignmentType.ROLE and item.role_id}
    if role_ids:
        rows = await db.scalars(select(User.id).where(User.company_id == company_id, User.role_id.in_(list(role_ids)), User.is_deleted.is_(False), User.is_active.is_(True)))
        user_ids.update(rows.all())

    territory_ids = {item.territory_id for item in assignments if item.assignment_type == ReminderAssignmentType.TERRITORY and item.territory_id}
    if territory_ids:
        rows = await db.scalars(select(User.id).where(User.company_id == company_id, User.territory_id.in_(list(territory_ids)), User.is_deleted.is_(False), User.is_active.is_(True)))
        user_ids.update(rows.all())

    return sorted(user_ids, key=str)


async def _sync_recipients(db: AsyncSession, reminder: Reminder, assignments: list[ReminderAssignmentIn], *, reset_state: bool = False) -> list[ReminderRecipient]:
    target_user_ids = set(await _resolve_assignment_user_ids(db, reminder.company_id, assignments))
    existing = list((await db.scalars(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder.id))).all())
    existing_by_user = {item.user_id: item for item in existing}

    for recipient in existing:
        if recipient.user_id not in target_user_ids:
            await db.delete(recipient)

    synced: list[ReminderRecipient] = []
    for user_id in target_user_ids:
        recipient = existing_by_user.get(user_id)
        if not recipient:
            recipient = ReminderRecipient(reminder_id=reminder.id, user_id=user_id, delivery_status=ReminderDeliveryStatus.PENDING.value)
            db.add(recipient)
        elif reset_state:
            recipient.delivery_status = ReminderDeliveryStatus.PENDING.value
            recipient.delivered_at = None
            recipient.acknowledged_at = None
            recipient.completed_at = None
            recipient.last_notification_id = None
        synced.append(recipient)
    await db.flush()
    return synced


async def _replace_assignments(db: AsyncSession, reminder: Reminder, assignments: list[ReminderAssignmentIn], *, reset_recipient_state: bool = False) -> list[ReminderRecipient]:
    existing = list((await db.scalars(select(ReminderAssignment).where(ReminderAssignment.reminder_id == reminder.id))).all())
    for item in existing:
        await db.delete(item)
    now = utcnow()
    for assignment in assignments:
        db.add(
            ReminderAssignment(
                reminder_id=reminder.id,
                assignment_type=assignment.assignment_type.value,
                user_id=assignment.user_id,
                role_id=assignment.role_id,
                territory_id=assignment.territory_id,
                created_at=now,
            )
        )
    await db.flush()
    return await _sync_recipients(db, reminder, assignments, reset_state=reset_recipient_state)


async def _serialize_assignments(db: AsyncSession, reminder_ids: list[uuid.UUID]) -> tuple[dict[uuid.UUID, list[ReminderAssignment]], dict[uuid.UUID, str], dict[uuid.UUID, str], dict[uuid.UUID, str]]:
    assignments = await reminder_repo.assignments_for_reminders(db, reminder_ids)
    by_reminder: dict[uuid.UUID, list[ReminderAssignment]] = defaultdict(list)
    user_ids = {item.user_id for item in assignments if item.user_id}
    role_ids = {item.role_id for item in assignments if item.role_id}
    territory_ids = {item.territory_id for item in assignments if item.territory_id}
    for assignment in assignments:
        by_reminder[assignment.reminder_id].append(assignment)

    user_names = {
        row.id: row.name
        for row in (await db.scalars(select(User).where(User.id.in_(list(user_ids))))).all()
    } if user_ids else {}
    role_names = {
        row.id: row.name
        for row in (await db.scalars(select(Role).where(Role.id.in_(list(role_ids))))).all()
    } if role_ids else {}
    territory_names = {
        row.id: (row.area or row.name)
        for row in (await db.scalars(select(Territory).where(Territory.id.in_(list(territory_ids))))).all()
    } if territory_ids else {}
    return by_reminder, user_names, role_names, territory_names


def _audience_summary(
    assignments: list[ReminderAssignment],
    *,
    user_names: dict[uuid.UUID, str],
    role_names: dict[uuid.UUID, str],
    territory_names: dict[uuid.UUID, str],
) -> ReminderAudienceSummary:
    if not assignments:
        return ReminderAudienceSummary(label="No audience", users=0, roles=0, territories=0, includes_all_company_users=False)
    if any(item.assignment_type == ReminderAssignmentType.ALL_COMPANY_USERS.value for item in assignments):
        return ReminderAudienceSummary(label="All Employees", users=0, roles=0, territories=0, includes_all_company_users=True)

    users = [user_names[item.user_id] for item in assignments if item.assignment_type == ReminderAssignmentType.USER.value and item.user_id in user_names]
    roles = [role_names[item.role_id] for item in assignments if item.assignment_type == ReminderAssignmentType.ROLE.value and item.role_id in role_names]
    territories = [territory_names[item.territory_id] for item in assignments if item.assignment_type == ReminderAssignmentType.TERRITORY.value and item.territory_id in territory_names]

    label = "No audience"
    if users:
        label = f"{len(users)} selected users" if len(users) > 1 else users[0]
    elif roles:
        label = f"{roles[0]} role" if len(roles) == 1 else f"{len(roles)} roles"
    elif territories:
        label = f"{territories[0]} Territory" if len(territories) == 1 else f"{len(territories)} territories"
    return ReminderAudienceSummary(label=label, users=len(users), roles=len(roles), territories=len(territories), includes_all_company_users=False)


def _recipient_progress(reminder: Reminder, recipients: list[ReminderRecipient]) -> ReminderRecipientProgress:
    total = len(recipients)
    pending = sum(1 for item in recipients if item.delivery_status == ReminderDeliveryStatus.PENDING.value)
    failed = sum(1 for item in recipients if item.delivery_status == ReminderDeliveryStatus.FAILED.value)
    completed = sum(1 for item in recipients if item.delivery_status == ReminderDeliveryStatus.COMPLETED.value)
    acknowledged = sum(1 for item in recipients if item.delivery_status in {ReminderDeliveryStatus.ACKNOWLEDGED.value, ReminderDeliveryStatus.COMPLETED.value})
    delivered = sum(1 for item in recipients if item.delivery_status in {ReminderDeliveryStatus.DELIVERED.value, ReminderDeliveryStatus.ACKNOWLEDGED.value, ReminderDeliveryStatus.COMPLETED.value})
    overdue = 0
    if _as_utc(reminder.due_at) < _as_utc(utcnow()):
        overdue = sum(1 for item in recipients if item.delivery_status != ReminderDeliveryStatus.COMPLETED.value)
    return ReminderRecipientProgress(total=total, delivered=delivered, acknowledged=acknowledged, completed=completed, failed=failed, pending=pending, overdue=overdue)


async def serialize_reminders(db: AsyncSession, reminders: list[Reminder], *, viewer_user_id: uuid.UUID | None = None) -> list[ReminderRead]:
    if not reminders:
        return []
    reminder_ids = [item.id for item in reminders]
    assignments_by_reminder, user_names, role_names, territory_names = await _serialize_assignments(db, reminder_ids)
    recipients = await reminder_repo.recipients_for_reminders(db, reminder_ids)
    recipients_by_reminder: dict[uuid.UUID, list[ReminderRecipient]] = defaultdict(list)
    viewer_recipient_by_reminder: dict[uuid.UUID, ReminderRecipient] = {}
    for recipient in recipients:
        recipients_by_reminder[recipient.reminder_id].append(recipient)
        if viewer_user_id and recipient.user_id == viewer_user_id:
            viewer_recipient_by_reminder[recipient.reminder_id] = recipient
    creator_ids = {item.created_by_user_id for item in reminders if item.created_by_user_id}
    creators = {
        row.id: row.name
        for row in (await db.scalars(select(User).where(User.id.in_(list(creator_ids))))).all()
    } if creator_ids else {}

    payloads: list[ReminderRead] = []
    for reminder in reminders:
        assignments = assignments_by_reminder.get(reminder.id, [])
        reminder_recipients = recipients_by_reminder.get(reminder.id, [])
        viewer_recipient = viewer_recipient_by_reminder.get(reminder.id)
        payloads.append(
            ReminderRead(
                id=reminder.id,
                company_id=reminder.company_id,
                created_by_user_id=reminder.created_by_user_id,
                created_by_name=creators.get(reminder.created_by_user_id) if reminder.created_by_user_id else None,
                title=reminder.title,
                description=reminder.description,
                category=reminder.category,
                priority=reminder.priority,
                start_at=reminder.start_at,
                due_at=reminder.due_at,
                timezone=reminder.timezone,
                recurrence_rule=reminder.recurrence_rule,
                recurrence_end_at=reminder.recurrence_end_at,
                status=reminder.status,
                requires_acknowledgement=reminder.requires_acknowledgement,
                action_url=reminder.action_url or f'/reminders/{reminder.id}',
                delivery_channels=list(reminder.delivery_channels or []),
                cancelled_at=reminder.cancelled_at,
                completed_at=reminder.completed_at,
                created_at=reminder.created_at,
                updated_at=reminder.updated_at,
                audience_summary=_audience_summary(assignments, user_names=user_names, role_names=role_names, territory_names=territory_names),
                recipient_progress=_recipient_progress(reminder, reminder_recipients),
                assignments=assignments,
                my_delivery_status=viewer_recipient.delivery_status if viewer_recipient else None,
                my_acknowledged_at=viewer_recipient.acknowledged_at if viewer_recipient else None,
                my_completed_at=viewer_recipient.completed_at if viewer_recipient else None,
            )
        )
    return payloads


async def _notify_delivery(db: AsyncSession, reminder: Reminder, recipient: ReminderRecipient, *, overdue: bool = False) -> tuple[ReminderDeliveryLog, bool]:
    log = await reminder_repo.get_delivery_log(db, reminder_id=reminder.id, recipient_user_id=recipient.user_id, scheduled_for=reminder.due_at)
    if log and log.status in {ReminderDeliveryStatus.DELIVERED.value, ReminderDeliveryStatus.ACKNOWLEDGED.value, ReminderDeliveryStatus.COMPLETED.value}:
        return log, False
    if not log:
        log = ReminderDeliveryLog(
            reminder_id=reminder.id,
            recipient_user_id=recipient.user_id,
            scheduled_for=reminder.due_at,
            status=ReminderDeliveryStatus.PENDING.value,
            attempts=0,
        )
        db.add(log)
        await db.flush()

    log.attempts += 1
    payload = NotificationCreate(
        recipient_user_id=recipient.user_id,
        type="reminder_overdue" if overdue else "reminder_due",
        title=("Reminder overdue" if overdue else "Reminder due") + f": {reminder.title}",
        message=(reminder.description or reminder.title),
        severity="warning" if overdue else "info",
        entity_type="reminder",
        entity_id=reminder.id,
        action_url=reminder.action_url or f'/reminders/{reminder.id}',
    )
    channels = await notification_service.channels_for_event(db, company_id=reminder.company_id, user_id=recipient.user_id, event_type=payload.type)
    if not channels:
        log.status = ReminderDeliveryStatus.FAILED.value
        log.last_error = "Notification preferences disabled all channels"
        recipient.delivery_status = ReminderDeliveryStatus.FAILED.value
        return log, False

    notification = await notification_service.create_notification(db, company_id=reminder.company_id, payload=payload)
    outbox_rows = await notification_service.enqueue_channels(db, company_id=reminder.company_id, notification=notification, user_id=recipient.user_id)

    recipient.delivery_status = ReminderDeliveryStatus.DELIVERED.value
    recipient.delivered_at = utcnow()
    recipient.last_notification_id = notification.id
    log.notification_id = notification.id
    log.status = ReminderDeliveryStatus.DELIVERED.value
    log.last_error = None
    log.sent_at = utcnow()
    return log, True


def _parse_recurrence_rule(rule: str | None) -> tuple[str, int] | None:
    if not rule:
        return None
    parts = {}
    for segment in rule.split(';'):
        if '=' not in segment:
            continue
        key, value = segment.split('=', 1)
        parts[key.strip().upper()] = value.strip().upper()
    freq = parts.get('FREQ')
    if freq not in {'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'}:
        return None
    interval_raw = parts.get('INTERVAL', '1')
    try:
        interval = max(1, int(interval_raw))
    except ValueError:
        interval = 1
    return freq, interval


def _add_months(value, months: int):
    year = value.year + (value.month - 1 + months) // 12
    month = (value.month - 1 + months) % 12 + 1
    day = min(value.day, [31, 29 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1])
    return value.replace(year=year, month=month, day=day)


def _compute_next_due_at(reminder: Reminder):
    parsed = _parse_recurrence_rule(reminder.recurrence_rule)
    if not parsed:
        return None
    freq, interval = parsed
    due_at = reminder.due_at
    if freq == 'DAILY':
        candidate = due_at + timedelta(days=interval)
    elif freq == 'WEEKLY':
        candidate = due_at + timedelta(weeks=interval)
    elif freq == 'MONTHLY':
        candidate = _add_months(due_at, interval)
    else:
        candidate = due_at.replace(year=due_at.year + interval)
    if reminder.recurrence_end_at and candidate > reminder.recurrence_end_at:
        return None
    return candidate


async def _advance_recurrence_if_needed(db: AsyncSession, reminder: Reminder) -> bool:
    next_due_at = _compute_next_due_at(reminder)
    if not next_due_at:
        return False
    offset = reminder.due_at - reminder.start_at if reminder.start_at else None
    reminder.due_at = next_due_at
    if offset is not None:
        reminder.start_at = next_due_at - offset
    reminder.status = ReminderStatus.SCHEDULED.value
    reminder.completed_at = None
    recipients = list((await db.scalars(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder.id))).all())
    for recipient in recipients:
        recipient.delivery_status = ReminderDeliveryStatus.PENDING.value
        recipient.delivered_at = None
        recipient.acknowledged_at = None
        recipient.completed_at = None
        recipient.last_notification_id = None
    return True


async def create_reminder(db: AsyncSession, user: User, data: ReminderCreate) -> Reminder:
    permission_codes = {permission.code for permission in user.role.permissions}
    if 'reminders.create' not in permission_codes and user.role.code != 'super_admin':
        raise HTTPException(403, 'Insufficient permissions')
    if not data.assignments:
        raise HTTPException(422, 'At least one assignment is required')
    _validate_schedule(data.start_at, data.due_at, data.recurrence_end_at)
    await _validate_assignments(db, user.company_id, data.assignments)

    reminder = Reminder(
        company_id=user.company_id,
        created_by_user_id=user.id,
        title=data.title,
        description=data.description,
        category=data.category.value,
        priority=data.priority.value,
        start_at=data.start_at,
        due_at=data.due_at,
        timezone=data.timezone,
        recurrence_rule=data.recurrence_rule,
        recurrence_end_at=data.recurrence_end_at,
        status=data.status.value,
        requires_acknowledgement=data.requires_acknowledgement,
        action_url=data.action_url,
        delivery_channels=data.delivery_channels,
    )
    db.add(reminder)
    await db.flush()
    await _replace_assignments(db, reminder, data.assignments)
    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'created', after={'title': reminder.title, 'status': reminder.status})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def update_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID, data: ReminderUpdate) -> Reminder:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, 'Reminder not found')
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, 'Insufficient permissions')

    before = {'title': reminder.title, 'status': reminder.status, 'due_at': reminder.due_at.isoformat()}
    patch = data.model_dump(exclude_unset=True)
    assignments = patch.pop('assignments', None)
    for key, value in patch.items():
        if hasattr(value, 'value'):
            value = value.value
        setattr(reminder, key, value)

    _validate_schedule(reminder.start_at, reminder.due_at, reminder.recurrence_end_at)
    if assignments is not None:
        if not assignments:
            raise HTTPException(422, 'At least one assignment is required')
        await _validate_assignments(db, user.company_id, assignments)
        await _replace_assignments(db, reminder, assignments)
    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'updated', before=before, after={'title': reminder.title, 'status': reminder.status, 'due_at': reminder.due_at.isoformat()})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def delete_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID) -> None:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, 'Reminder not found')
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, 'Insufficient permissions')
    reminder.is_deleted = True
    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'deleted', before={'title': reminder.title, 'status': reminder.status})
    await db.commit()


async def cancel_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID) -> Reminder:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, 'Reminder not found')
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, 'Insufficient permissions')
    previous_status = reminder.status
    reminder.status = ReminderStatus.CANCELLED.value
    reminder.cancelled_at = utcnow()
    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'cancelled', before={'status': previous_status}, after={'status': ReminderStatus.CANCELLED.value})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def acknowledge_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID) -> Reminder:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, 'Reminder not found')
    recipient = await reminder_repo.get_recipient(db, reminder_id=reminder.id, user_id=user.id)
    if not recipient and not _can_manage_all(user):
        raise HTTPException(403, 'Reminder is not assigned to the current user')
    if reminder.requires_acknowledgement is False and not _can_manage_all(user):
        raise HTTPException(422, 'This reminder does not require acknowledgement')
    if recipient:
        recipient.delivery_status = ReminderDeliveryStatus.ACKNOWLEDGED.value
        recipient.acknowledged_at = utcnow()
        if not recipient.delivered_at:
            recipient.delivered_at = recipient.acknowledged_at
    if reminder.status == ReminderStatus.SCHEDULED.value:
        reminder.status = ReminderStatus.ACTIVE.value
    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'acknowledged', after={'status': reminder.status})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def complete_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID) -> Reminder:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, 'Reminder not found')
    recipient = await reminder_repo.get_recipient(db, reminder_id=reminder.id, user_id=user.id)
    if not recipient and not _can_manage_all(user):
        raise HTTPException(403, 'Reminder is not assigned to the current user')

    now = utcnow()
    if recipient:
        recipient.delivery_status = ReminderDeliveryStatus.COMPLETED.value
        recipient.completed_at = now
        recipient.acknowledged_at = recipient.acknowledged_at or now
        recipient.delivered_at = recipient.delivered_at or now

    recipients = list((await db.scalars(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder.id))).all())
    if recipients and all(item.completed_at for item in recipients):
        reminder.completed_at = now
        reminder.status = ReminderStatus.COMPLETED.value
        advanced = await _advance_recurrence_if_needed(db, reminder)
        if advanced:
            reminder.status = ReminderStatus.SCHEDULED.value
    elif reminder.status == ReminderStatus.SCHEDULED.value:
        reminder.status = ReminderStatus.ACTIVE.value

    await audit(db, user.company_id, user.id, 'reminder', reminder.id, 'completed', after={'status': reminder.status})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def process_due_reminders(db: AsyncSession, *, batch_size: int = 25) -> dict[str, int]:
    now = utcnow()
    reminders = await reminder_repo.list_due_for_delivery(db, now=now, batch_size=batch_size)
    delivered = 0
    failed = 0
    reminders_touched = 0
    for reminder in reminders:
        assignments = [
            ReminderAssignmentIn(
                assignment_type=ReminderAssignmentType(item.assignment_type),
                user_id=item.user_id,
                role_id=item.role_id,
                territory_id=item.territory_id,
            )
            for item in (await reminder_repo.assignments_for_reminders(db, [reminder.id]))
        ]
        recipients = await _sync_recipients(db, reminder, assignments)
        if not recipients:
            reminder.status = ReminderStatus.EXPIRED.value
            reminders_touched += 1
            continue
        overdue = _as_utc(reminder.due_at) < _as_utc(now)
        for recipient in recipients:
            try:
                _, sent = await _notify_delivery(db, reminder, recipient, overdue=overdue)
                if sent:
                    delivered += 1
                else:
                    failed += 1
            except Exception as exc:
                logger.exception('reminder.delivery_failed', extra={'reminder_id': str(reminder.id), 'user_id': str(recipient.user_id)})
                log = await reminder_repo.get_delivery_log(db, reminder_id=reminder.id, recipient_user_id=recipient.user_id, scheduled_for=reminder.due_at)
                if not log:
                    log = ReminderDeliveryLog(reminder_id=reminder.id, recipient_user_id=recipient.user_id, scheduled_for=reminder.due_at, attempts=1)
                    db.add(log)
                log.status = ReminderDeliveryStatus.FAILED.value
                log.last_error = str(exc)
                recipient.delivery_status = ReminderDeliveryStatus.FAILED.value
                failed += 1
        reminder.status = ReminderStatus.ACTIVE.value
        reminders_touched += 1
    await db.commit()
    return {'processed': len(reminders), 'delivered': delivered, 'failed': failed, 'reminders_touched': reminders_touched}


async def list_reminders_for_user(
    db: AsyncSession,
    *,
    user: User,
    search: str | None,
    page: int,
    size: int,
    filters: dict[str, object] | None = None,
) -> tuple[list[ReminderRead], int]:
    rows, total = await reminder_repo.list_visible(
        db,
        company_id=user.company_id,
        user_id=user.id,
        role_id=user.role_id,
        territory_id=user.territory_id,
        search=search,
        page=page,
        size=size,
        filters=filters,
        manageable=_can_manage_all(user),
    )
    return await serialize_reminders(db, rows, viewer_user_id=user.id), total


async def get_summary(db: AsyncSession, *, user: User) -> ReminderSummary:
    rows, _ = await reminder_repo.list_visible(
        db,
        company_id=user.company_id,
        user_id=user.id,
        role_id=user.role_id,
        territory_id=user.territory_id,
        search=None,
        page=1,
        size=500,
        manageable=_can_manage_all(user),
    )
    now = utcnow()
    today = now.astimezone(ZoneInfo('Asia/Kolkata')).date()
    return ReminderSummary(
        due_today=sum(1 for item in rows if _as_utc(item.due_at).astimezone(ZoneInfo('Asia/Kolkata')).date() == today and item.status not in {ReminderStatus.COMPLETED.value, ReminderStatus.CANCELLED.value}),
        upcoming=sum(1 for item in rows if _as_utc(item.due_at) > _as_utc(now) and item.status in {ReminderStatus.DRAFT.value, ReminderStatus.SCHEDULED.value, ReminderStatus.ACTIVE.value}),
        overdue=sum(1 for item in rows if _as_utc(item.due_at) < _as_utc(now) and item.status not in {ReminderStatus.COMPLETED.value, ReminderStatus.CANCELLED.value, ReminderStatus.EXPIRED.value}),
        completed=sum(1 for item in rows if item.status == ReminderStatus.COMPLETED.value),
        scheduled=sum(1 for item in rows if item.status == ReminderStatus.SCHEDULED.value),
        cancelled=sum(1 for item in rows if item.status == ReminderStatus.CANCELLED.value),
    )
