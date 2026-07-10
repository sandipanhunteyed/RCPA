from dataclasses import dataclass

from app.core.config import settings
from app.core.security import utcnow
from app.models.notification import Notification, NotificationOutbox


@dataclass
class DispatchResult:
    status: str
    error: str | None = None


class InAppDispatcher:
    async def dispatch(self, outbox: NotificationOutbox, notification: Notification) -> DispatchResult:
        del notification
        outbox.status = "sent"
        outbox.sent_at = utcnow()
        outbox.last_error = None
        return DispatchResult(status="sent")


class EmailDispatcher:
    async def dispatch(self, outbox: NotificationOutbox, notification: Notification) -> DispatchResult:
        del notification
        if not settings.notification_email_enabled:
            outbox.status = "skipped"
            outbox.last_error = "Email dispatcher disabled"
            return DispatchResult(status="skipped", error=outbox.last_error)
        outbox.status = "failed"
        outbox.last_error = "Email adapter not configured"
        return DispatchResult(status="failed", error=outbox.last_error)


class PushDispatcher:
    async def dispatch(self, outbox: NotificationOutbox, notification: Notification) -> DispatchResult:
        del notification
        if not settings.notification_push_enabled:
            outbox.status = "skipped"
            outbox.last_error = "Push dispatcher disabled"
            return DispatchResult(status="skipped", error=outbox.last_error)
        outbox.status = "failed"
        outbox.last_error = "Push adapter not configured"
        return DispatchResult(status="failed", error=outbox.last_error)


DISPATCHERS = {
    "in_app": InAppDispatcher(),
    "email": EmailDispatcher(),
    "push": PushDispatcher(),
}
