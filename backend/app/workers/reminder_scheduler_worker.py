import argparse
import asyncio
import logging

from app.core.config import settings
from app.core.database import get_db
from app.services.reminder_service import process_due_reminders

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def run_once() -> None:
    async for db in get_db():
        result = await process_due_reminders(db, batch_size=settings.reminder_scheduler_batch_size)
        logger.info("reminder.scheduler_once", extra=result)
        return


async def run_forever(interval_seconds: int) -> None:
    while True:
        await run_once()
        await asyncio.sleep(interval_seconds)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Process due reminder deliveries")
    parser.add_argument("--once", action="store_true", help="Process one due-reminder batch and exit")
    parser.add_argument("--interval", type=int, default=30, help="Polling interval in seconds for continuous mode")
    args = parser.parse_args()
    asyncio.run(run_once() if args.once else run_forever(args.interval))
