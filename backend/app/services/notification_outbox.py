from datetime import timedelta
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import utcnow
from app.models.notification import Notification, NotificationOutbox
from app.repositories.notifications import notification_repo
from app.services.notification_dispatcher import DISPATCHERS

logger = logging.getLogger(__name__)


def _retry_delay_minutes(attempts: int) -> int:
    return min(60, 2 ** max(0, attempts - 1))


async def process_outbox_batch(db: AsyncSession, batch_size: int | None = None) -> dict[str, int]:
    now = utcnow()
    rows = await notification_repo.claim_outbox_batch(db, batch_size=batch_size or settings.notification_outbox_batch_size, now=now)
    processed = 0
    sent = 0
    failed = 0
    skipped = 0

    for row in rows:
        processed += 1
        notification = await db.get(Notification, row.notification_id)
        if not notification:
            row.status = "failed"
            row.last_error = "Notification record not found"
            failed += 1
            continue
        dispatcher = DISPATCHERS.get(row.channel)
        if not dispatcher:
            row.status = "failed"
            row.last_error = f"Unsupported channel: {row.channel}"
            failed += 1
            continue
        result = await dispatcher.dispatch(row, notification)
        if result.status == "sent":
            sent += 1
        elif result.status == "skipped":
            skipped += 1
        else:
            if row.attempts >= settings.notification_outbox_max_attempts:
                row.status = "failed"
            else:
                row.status = "pending"
                row.scheduled_at = utcnow() + timedelta(minutes=_retry_delay_minutes(row.attempts))
            failed += 1
        logger.info(
            "notification.outbox_processed",
            extra={
                "outbox_id": str(row.id),
                "notification_id": str(row.notification_id),
                "channel": row.channel,
                "status": row.status,
                "attempts": row.attempts,
            },
        )

    await db.commit()
    return {"processed": processed, "sent": sent, "failed": failed, "skipped": skipped}
