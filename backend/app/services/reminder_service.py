import uuid
from collections import defaultdict

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.master import Territory
from app.models.reminder import Reminder, ReminderAssignment, ReminderAssignmentType, ReminderStatus
from app.models.user import Role, User
from app.repositories.reminders import reminder_repo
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
        count = await db.scalar(select(func.count()).select_from(User).where(User.company_id == company_id, User.id.in_(user_ids), User.is_deleted.is_(False)))
        if count != len(set(user_ids)):
            raise HTTPException(422, "One or more assigned users are outside the current company")
    if role_ids:
        count = await db.scalar(select(func.count()).select_from(Role).where(Role.company_id == company_id, Role.id.in_(role_ids), Role.is_deleted.is_(False)))
        if count != len(set(role_ids)):
            raise HTTPException(422, "One or more assigned roles are outside the current company")
    if territory_ids:
        count = await db.scalar(select(func.count()).select_from(Territory).where(Territory.company_id == company_id, Territory.id.in_(territory_ids), Territory.is_deleted.is_(False)))
        if count != len(set(territory_ids)):
            raise HTTPException(422, "One or more assigned territories are outside the current company")


def _validate_schedule(start_at, due_at, recurrence_end_at) -> None:
    if start_at and due_at < start_at:
        raise HTTPException(422, "Due date cannot be before the start date")
    if recurrence_end_at and recurrence_end_at < due_at:
        raise HTTPException(422, "Recurrence end cannot be before the due date")


async def _replace_assignments(db: AsyncSession, reminder_id: uuid.UUID, assignments: list[ReminderAssignmentIn]) -> None:
    existing = list((await db.scalars(select(ReminderAssignment).where(ReminderAssignment.reminder_id == reminder_id))).all())
    for item in existing:
        await db.delete(item)
    now = utcnow()
    for assignment in assignments:
        db.add(
            ReminderAssignment(
                reminder_id=reminder_id,
                assignment_type=assignment.assignment_type.value,
                user_id=assignment.user_id,
                role_id=assignment.role_id,
                territory_id=assignment.territory_id,
                created_at=now,
            )
        )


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


async def serialize_reminders(db: AsyncSession, reminders: list[Reminder]) -> list[ReminderRead]:
    if not reminders:
        return []
    reminder_ids = [item.id for item in reminders]
    assignments_by_reminder, user_names, role_names, territory_names = await _serialize_assignments(db, reminder_ids)
    creator_ids = {item.created_by_user_id for item in reminders if item.created_by_user_id}
    creators = {
        row.id: row.name
        for row in (await db.scalars(select(User).where(User.id.in_(list(creator_ids))))).all()
    } if creator_ids else {}

    payloads: list[ReminderRead] = []
    for reminder in reminders:
        assignments = assignments_by_reminder.get(reminder.id, [])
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
                action_url=reminder.action_url,
                delivery_channels=list(reminder.delivery_channels or []),
                cancelled_at=reminder.cancelled_at,
                completed_at=reminder.completed_at,
                created_at=reminder.created_at,
                updated_at=reminder.updated_at,
                audience_summary=_audience_summary(assignments, user_names=user_names, role_names=role_names, territory_names=territory_names),
                recipient_progress=ReminderRecipientProgress(),
                assignments=assignments,
            )
        )
    return payloads


async def create_reminder(db: AsyncSession, user: User, data: ReminderCreate) -> Reminder:
    permission_codes = {permission.code for permission in user.role.permissions}
    if "reminders.create" not in permission_codes and user.role.code != "super_admin":
        raise HTTPException(403, "Insufficient permissions")
    if not data.assignments:
        raise HTTPException(422, "At least one assignment is required")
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
    await _replace_assignments(db, reminder.id, data.assignments)
    await audit(db, user.company_id, user.id, "reminder", reminder.id, "created", after={"title": reminder.title, "status": reminder.status})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def update_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID, data: ReminderUpdate) -> Reminder:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, "Insufficient permissions")

    before = {"title": reminder.title, "status": reminder.status, "due_at": reminder.due_at.isoformat()}
    patch = data.model_dump(exclude_unset=True)
    assignments = patch.pop("assignments", None)
    for key, value in patch.items():
        if hasattr(value, "value"):
            value = value.value
        setattr(reminder, key, value)

    _validate_schedule(reminder.start_at, reminder.due_at, reminder.recurrence_end_at)
    if assignments is not None:
        if not assignments:
            raise HTTPException(422, "At least one assignment is required")
        await _validate_assignments(db, user.company_id, assignments)
        await _replace_assignments(db, reminder.id, assignments)
    await audit(db, user.company_id, user.id, "reminder", reminder.id, "updated", before=before, after={"title": reminder.title, "status": reminder.status, "due_at": reminder.due_at.isoformat()})
    await db.commit()
    await db.refresh(reminder)
    return reminder


async def delete_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID) -> None:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, "Insufficient permissions")
    reminder.is_deleted = True
    await audit(db, user.company_id, user.id, "reminder", reminder.id, "deleted", before={"title": reminder.title, "status": reminder.status})
    await db.commit()


async def cancel_reminder(db: AsyncSession, user: User, reminder_id: uuid.UUID) -> Reminder:
    reminder = await reminder_repo.get(db, reminder_id, user.company_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    if not _can_edit_reminder(user, reminder):
        raise HTTPException(403, "Insufficient permissions")
    previous_status = reminder.status
    reminder.status = ReminderStatus.CANCELLED.value
    reminder.cancelled_at = utcnow()
    await audit(db, user.company_id, user.id, "reminder", reminder.id, "cancelled", before={"status": previous_status}, after={"status": ReminderStatus.CANCELLED.value})
    await db.commit()
    await db.refresh(reminder)
    return reminder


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
    return await serialize_reminders(db, rows), total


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
    today = now.date()
    return ReminderSummary(
        due_today=sum(1 for item in rows if item.due_at.date() == today and item.status not in {ReminderStatus.COMPLETED.value, ReminderStatus.CANCELLED.value}),
        upcoming=sum(1 for item in rows if item.due_at > now and item.status in {ReminderStatus.DRAFT.value, ReminderStatus.SCHEDULED.value, ReminderStatus.ACTIVE.value}),
        overdue=sum(1 for item in rows if item.due_at < now and item.status not in {ReminderStatus.COMPLETED.value, ReminderStatus.CANCELLED.value, ReminderStatus.EXPIRED.value}),
        completed=sum(1 for item in rows if item.status == ReminderStatus.COMPLETED.value),
        scheduled=sum(1 for item in rows if item.status == ReminderStatus.SCHEDULED.value),
        cancelled=sum(1 for item in rows if item.status == ReminderStatus.CANCELLED.value),
    )
