import logging
import uuid
from collections.abc import Iterable

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.notification import DeviceToken, Notification, NotificationOutbox
from app.models.user import Role, RoleCode, User
from app.repositories.notifications import notification_repo
from app.schemas.notification import NotificationCreate, NotificationPreferenceUpdate

logger = logging.getLogger(__name__)

SURVEY_EVENT_TYPES = {"survey_submitted"}
SECURITY_EVENT_TYPES = {"user_created", "password_reset", "role_changed", "permission_changed"}
IMPORT_EVENT_TYPES = {"import_completed", "import_failed"}
REMINDER_EVENT_TYPES = {"reminder_due", "reminder_overdue", "reminder_assigned"}


class NotificationService:
    async def create_notification(self, db: AsyncSession, *, company_id: uuid.UUID, payload: NotificationCreate) -> Notification:
        data = payload.model_dump()
        notification = Notification(company_id=company_id, **data)
        db.add(notification)
        await db.flush()
        return notification

    async def channels_for_event(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID, event_type: str) -> list[str]:
        preferences = await notification_repo.get_or_create_preference(db, company_id=company_id, user_id=user_id)
        if not self._event_enabled(preferences, event_type):
            return []
        channels: list[str] = []
        if preferences.in_app_enabled:
            channels.append("in_app")
        if preferences.email_enabled:
            channels.append("email")
        if preferences.push_enabled:
            channels.append("push")
        return channels

    async def enqueue_channels(self, db: AsyncSession, *, company_id: uuid.UUID, notification: Notification, user_id: uuid.UUID) -> list[NotificationOutbox]:
        channels = await self.channels_for_event(db, company_id=company_id, user_id=user_id, event_type=notification.type)
        rows: list[NotificationOutbox] = []
        for channel in channels:
            row = NotificationOutbox(company_id=company_id, notification_id=notification.id, channel=channel, status="pending")
            db.add(row)
            rows.append(row)
        await db.flush()
        return rows

    async def notify_user(self, db: AsyncSession, *, company_id: uuid.UUID, recipient_user_id: uuid.UUID, payload: NotificationCreate) -> Notification | None:
        try:
            channels = await self.channels_for_event(db, company_id=company_id, user_id=recipient_user_id, event_type=payload.type)
            if not channels:
                return None
            notification = await self.create_notification(db, company_id=company_id, payload=payload.model_copy(update={"recipient_user_id": recipient_user_id}))
            await self.enqueue_channels(db, company_id=company_id, notification=notification, user_id=recipient_user_id)
            await db.commit()
            await db.refresh(notification)
            return notification
        except Exception:
            logger.exception("notification.notify_user_failed", extra={"company_id": str(company_id), "recipient_user_id": str(recipient_user_id), "type": payload.type})
            await db.rollback()
            return None

    async def notify_role(self, db: AsyncSession, *, company_id: uuid.UUID, role_codes: Iterable[str], payload_builder) -> list[Notification]:
        rows = list((await db.scalars(select(User).join(Role, User.role_id == Role.id).where(User.company_id == company_id, User.is_deleted.is_(False), User.is_active.is_(True), Role.code.in_(list(role_codes))))).all())
        sent: list[Notification] = []
        for user in rows:
            payload = payload_builder(user)
            result = await self.notify_user(db, company_id=company_id, recipient_user_id=user.id, payload=payload)
            if result:
                sent.append(result)
        return sent

    async def notify_managers_for_company(self, db: AsyncSession, *, company_id: uuid.UUID, subject_user: User, payload_builder) -> list[Notification]:
        recipients_by_id: dict[uuid.UUID, User] = {}
        if subject_user.manager_id:
            manager = await db.get(User, subject_user.manager_id)
            if manager and manager.company_id == company_id and manager.is_active and not manager.is_deleted:
                recipients_by_id[manager.id] = manager
        admins = list((await db.scalars(select(User).join(Role, User.role_id == Role.id).where(User.company_id == company_id, User.is_active.is_(True), User.is_deleted.is_(False), Role.code.in_([RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value])))).all())
        for admin in admins:
            recipients_by_id[admin.id] = admin
        recipients = list(recipients_by_id.values())
        if len(recipients) > 1:
            recipients = [u for u in recipients if u.id != subject_user.id]
        sent: list[Notification] = []
        for user in recipients:
            payload = payload_builder(user)
            result = await self.notify_user(db, company_id=company_id, recipient_user_id=user.id, payload=payload)
            if result:
                sent.append(result)
        return sent

    async def safe_notify_managers(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        subject_user: User,
        type: str,
        title: str,
        message: str,
        severity: str = "info",
        entity_type: str | None = None,
        entity_id: uuid.UUID | None = None,
        action_url: str | None = None,
    ) -> list[Notification]:
        return await self.notify_managers_for_company(
            db,
            company_id=company_id,
            subject_user=subject_user,
            payload_builder=lambda recipient: NotificationCreate(
                recipient_user_id=recipient.id,
                type=type,
                title=title[:180],
                message=message,
                severity=severity,
                entity_type=entity_type,
                entity_id=entity_id,
                action_url=action_url,
            ),
        )

    async def safe_notify_user(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        recipient_user_id: uuid.UUID,
        type: str,
        title: str,
        message: str,
        severity: str = "info",
        entity_type: str | None = None,
        entity_id: uuid.UUID | None = None,
        action_url: str | None = None,
    ) -> Notification | None:
        return await self.notify_user(
            db,
            company_id=company_id,
            recipient_user_id=recipient_user_id,
            payload=NotificationCreate(
                recipient_user_id=recipient_user_id,
                type=type,
                title=title[:180],
                message=message,
                severity=severity,
                entity_type=entity_type,
                entity_id=entity_id,
                action_url=action_url,
            ),
        )

    async def mark_read(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID, notification_id: uuid.UUID) -> Notification | None:
        notification = await notification_repo.get_notification(db, company_id=company_id, user_id=user_id, notification_id=notification_id)
        if not notification:
            return None
        notification.is_read = True
        notification.read_at = utcnow()
        await db.commit()
        await db.refresh(notification)
        return notification

    async def mark_all_read(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID) -> int:
        res = await db.execute(
            update(Notification)
            .where(
                Notification.company_id == company_id,
                Notification.recipient_user_id == user_id,
                Notification.is_read.is_(False),
            )
            .values(is_read=True, read_at=utcnow())
        )
        await db.commit()
        return int(res.rowcount or 0)

    async def get_unread_count(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID) -> int:
        return await notification_repo.unread_count(db, company_id=company_id, user_id=user_id)

    async def get_preferences(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID):
        pref = await notification_repo.get_or_create_preference(db, company_id=company_id, user_id=user_id)
        await db.commit()
        await db.refresh(pref)
        return pref

    async def update_preferences(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID, data: NotificationPreferenceUpdate):
        pref = await notification_repo.get_or_create_preference(db, company_id=company_id, user_id=user_id)
        for key, value in data.model_dump().items():
            setattr(pref, key, value)
        await db.commit()
        await db.refresh(pref)
        return pref

    async def upsert_device_token(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID, token: str, platform: str, device_name: str | None):
        device = await db.scalar(select(DeviceToken).where(DeviceToken.token == token))
        if not device:
            device = DeviceToken(company_id=company_id, user_id=user_id, token=token, platform=platform, device_name=device_name, is_active=True, last_seen_at=utcnow())
            db.add(device)
        else:
            if device.company_id != company_id or device.user_id != user_id:
                device.company_id = company_id
                device.user_id = user_id
            device.platform = platform
            device.device_name = device_name
            device.is_active = True
            device.last_seen_at = utcnow()
        await db.commit()
        await db.refresh(device)
        return device

    async def delete_device_token(self, db: AsyncSession, *, company_id: uuid.UUID, user_id: uuid.UUID, token_id: uuid.UUID) -> bool:
        token = await db.scalar(select(DeviceToken).where(DeviceToken.id == token_id, DeviceToken.company_id == company_id, DeviceToken.user_id == user_id))
        if not token:
            return False
        token.is_active = False
        token.last_seen_at = utcnow()
        await db.commit()
        return True

    def _event_enabled(self, preferences, event_type: str) -> bool:
        if event_type in SURVEY_EVENT_TYPES:
            return preferences.survey_submitted
        if event_type in SECURITY_EVENT_TYPES:
            return preferences.user_security
        if event_type in IMPORT_EVENT_TYPES:
            return preferences.imports
        if event_type in REMINDER_EVENT_TYPES:
            return preferences.reminders
        return True


notification_service = NotificationService()
