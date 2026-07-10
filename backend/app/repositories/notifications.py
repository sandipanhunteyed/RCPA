from datetime import datetime
from typing import Any

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import DeviceToken, Notification, NotificationOutbox, NotificationPreference


class NotificationRepository:
    async def list_notifications(
        self,
        db: AsyncSession,
        *,
        company_id,
        user_id,
        search: str | None,
        page: int,
        size: int,
        is_read: bool | None = None,
        type: str | None = None,
        severity: str | None = None,
    ) -> tuple[list[Notification], int]:
        stmt = select(Notification).where(Notification.company_id == company_id, Notification.recipient_user_id == user_id)
        count_stmt = select(func.count()).select_from(Notification).where(Notification.company_id == company_id, Notification.recipient_user_id == user_id)
        if search:
            condition = or_(Notification.title.ilike(f"%{search}%"), Notification.message.ilike(f"%{search}%"), Notification.type.ilike(f"%{search}%"))
            stmt = stmt.where(condition)
            count_stmt = count_stmt.where(condition)
        if is_read is not None:
            stmt = stmt.where(Notification.is_read == is_read)
            count_stmt = count_stmt.where(Notification.is_read == is_read)
        if type:
            stmt = stmt.where(Notification.type == type)
            count_stmt = count_stmt.where(Notification.type == type)
        if severity:
            stmt = stmt.where(Notification.severity == severity)
            count_stmt = count_stmt.where(Notification.severity == severity)
        stmt = stmt.order_by(Notification.created_at.desc()).offset((page - 1) * size).limit(size)
        rows = list((await db.scalars(stmt)).all())
        total = await db.scalar(count_stmt) or 0
        return rows, total

    async def unread_count(self, db: AsyncSession, *, company_id, user_id) -> int:
        return int(await db.scalar(select(func.count()).select_from(Notification).where(Notification.company_id == company_id, Notification.recipient_user_id == user_id, Notification.is_read.is_(False))) or 0)

    async def get_notification(self, db: AsyncSession, *, company_id, user_id, notification_id):
        return await db.scalar(select(Notification).where(Notification.id == notification_id, Notification.company_id == company_id, Notification.recipient_user_id == user_id))

    async def get_or_create_preference(self, db: AsyncSession, *, company_id, user_id) -> NotificationPreference:
        pref = await db.scalar(select(NotificationPreference).where(NotificationPreference.company_id == company_id, NotificationPreference.user_id == user_id))
        if pref:
            return pref
        pref = NotificationPreference(company_id=company_id, user_id=user_id)
        db.add(pref)
        await db.flush()
        return pref

    async def list_device_tokens(self, db: AsyncSession, *, company_id, user_id) -> list[DeviceToken]:
        return list((await db.scalars(select(DeviceToken).where(DeviceToken.company_id == company_id, DeviceToken.user_id == user_id, DeviceToken.is_active.is_(True)).order_by(DeviceToken.updated_at.desc()))).all())

    async def claim_outbox_batch(self, db: AsyncSession, *, batch_size: int, now: datetime) -> list[NotificationOutbox]:
        stmt = (
            select(NotificationOutbox)
            .where(
                NotificationOutbox.status == "pending",
                or_(NotificationOutbox.scheduled_at.is_(None), NotificationOutbox.scheduled_at <= now),
            )
            .order_by(NotificationOutbox.created_at.asc())
            .limit(batch_size)
            .with_for_update(skip_locked=True)
        )
        rows = list((await db.scalars(stmt)).all())
        for row in rows:
            row.status = "processing"
            row.attempts += 1
        await db.flush()
        return rows


notification_repo = NotificationRepository()
