import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.reminder import Reminder, ReminderAssignment, ReminderDeliveryLog, ReminderRecipient, ReminderAssignmentType


class ReminderRepository:
    async def get(self, db: AsyncSession, reminder_id: uuid.UUID, company_id: uuid.UUID) -> Reminder | None:
        return await db.scalar(
            select(Reminder).where(
                Reminder.id == reminder_id,
                Reminder.company_id == company_id,
                Reminder.is_deleted.is_(False),
            )
        )

    async def list_visible(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user_id: uuid.UUID,
        role_id: uuid.UUID,
        territory_id: uuid.UUID | None,
        search: str | None,
        page: int,
        size: int,
        filters: dict[str, object] | None = None,
        manageable: bool = False,
    ) -> tuple[list[Reminder], int]:
        stmt: Select = select(Reminder)
        count_stmt: Select = select(func.count()).select_from(Reminder)

        conditions = [Reminder.company_id == company_id, Reminder.is_deleted.is_(False)]
        if search:
            search_like = f"%{search}%"
            conditions.append(or_(Reminder.title.ilike(search_like), Reminder.description.ilike(search_like)))

        for key, value in (filters or {}).items():
            if value is None or value == "":
                continue
            if key == "assigned_to_me" and value:
                manageable = False
                continue
            if key == "created_by_me" and value:
                conditions.append(Reminder.created_by_user_id == user_id)
                continue
            if key == "overdue" and value:
                conditions.append(Reminder.due_at < func.now())
                continue
            if hasattr(Reminder, key):
                conditions.append(getattr(Reminder, key) == value)

        if not manageable:
            visible_ids = (
                select(ReminderAssignment.reminder_id)
                .where(
                    or_(
                        (ReminderAssignment.assignment_type == ReminderAssignmentType.ALL_COMPANY_USERS.value),
                        (ReminderAssignment.assignment_type == ReminderAssignmentType.USER.value) & (ReminderAssignment.user_id == user_id),
                        (ReminderAssignment.assignment_type == ReminderAssignmentType.ROLE.value) & (ReminderAssignment.role_id == role_id),
                        (ReminderAssignment.assignment_type == ReminderAssignmentType.TERRITORY.value) & (ReminderAssignment.territory_id == territory_id),
                    )
                )
            )
            conditions.append(or_(Reminder.created_by_user_id == user_id, Reminder.id.in_(visible_ids)))

        for condition in conditions:
            stmt = stmt.where(condition)
            count_stmt = count_stmt.where(condition)

        stmt = stmt.order_by(Reminder.due_at.asc(), Reminder.created_at.desc()).offset((page - 1) * size).limit(size)
        rows = list((await db.scalars(stmt)).all())
        total = await db.scalar(count_stmt) or 0
        return rows, total

    async def assignments_for_reminders(self, db: AsyncSession, reminder_ids: Sequence[uuid.UUID]) -> list[ReminderAssignment]:
        if not reminder_ids:
            return []
        return list((await db.scalars(select(ReminderAssignment).where(ReminderAssignment.reminder_id.in_(list(reminder_ids))))).all())

    async def recipients_for_reminders(self, db: AsyncSession, reminder_ids: Sequence[uuid.UUID]) -> list[ReminderRecipient]:
        if not reminder_ids:
            return []
        return list((await db.scalars(select(ReminderRecipient).where(ReminderRecipient.reminder_id.in_(list(reminder_ids))))).all())

    async def get_recipient(self, db: AsyncSession, *, reminder_id: uuid.UUID, user_id: uuid.UUID) -> ReminderRecipient | None:
        return await db.scalar(select(ReminderRecipient).where(ReminderRecipient.reminder_id == reminder_id, ReminderRecipient.user_id == user_id))

    async def delivery_logs_for_occurrence(self, db: AsyncSession, *, reminder_id: uuid.UUID, scheduled_for: datetime) -> list[ReminderDeliveryLog]:
        return list((await db.scalars(select(ReminderDeliveryLog).where(ReminderDeliveryLog.reminder_id == reminder_id, ReminderDeliveryLog.scheduled_for == scheduled_for))).all())

    async def get_delivery_log(self, db: AsyncSession, *, reminder_id: uuid.UUID, recipient_user_id: uuid.UUID, scheduled_for: datetime) -> ReminderDeliveryLog | None:
        return await db.scalar(
            select(ReminderDeliveryLog).where(
                ReminderDeliveryLog.reminder_id == reminder_id,
                ReminderDeliveryLog.recipient_user_id == recipient_user_id,
                ReminderDeliveryLog.scheduled_for == scheduled_for,
            )
        )

    async def list_due_for_delivery(self, db: AsyncSession, *, now: datetime, batch_size: int) -> list[Reminder]:
        stmt = (
            select(Reminder)
            .where(
                Reminder.is_deleted.is_(False),
                Reminder.status.in_(["scheduled", "active"]),
                Reminder.due_at <= now,
                or_(Reminder.start_at.is_(None), Reminder.start_at <= now),
            )
            .order_by(Reminder.due_at.asc(), Reminder.created_at.asc())
            .limit(batch_size)
            .with_for_update(skip_locked=True)
        )
        return list((await db.scalars(stmt)).all())


reminder_repo = ReminderRepository()
