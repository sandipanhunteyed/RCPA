import argparse
import asyncio
import logging
import uuid

from sqlalchemy import select

from app.core.database import get_db
from app.models.user import RoleCode, User
from app.services.master_request_service import backfill_master_request_survey_references

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def _resolve_actor(db, *, actor_email: str | None, company_id: uuid.UUID | None) -> User:
    filters = []
    if actor_email:
        filters.append(User.email == actor_email)
    else:
        filters.append(User.role.has(code=RoleCode.SUPER_ADMIN.value))
    if company_id is not None:
        filters.append(User.company_id == company_id)
    actor = await db.scalar(select(User).where(*filters).order_by(User.created_at.asc()))
    if actor is None:
        raise RuntimeError("Could not resolve an actor for the master-request survey backfill run")
    return actor


async def run_once(*, actor_email: str | None, company_id: uuid.UUID | None) -> None:
    async for db in get_db():
        actor = await _resolve_actor(db, actor_email=actor_email, company_id=company_id)
        result = await backfill_master_request_survey_references(db, actor=actor, company_id=company_id)
        await db.commit()
        logger.info("master_request.survey_backfill", extra={"company_id": str(company_id) if company_id else None, **result})
        print(result)
        return


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Backfill survey records for resolved master requests")
    parser.add_argument("--actor-email", help="Email of the admin/super admin actor used for audit attribution")
    parser.add_argument("--company-id", help="Optional company UUID to scope the backfill")
    args = parser.parse_args()
    company_id = uuid.UUID(args.company_id) if args.company_id else None
    asyncio.run(run_once(actor_email=args.actor_email, company_id=company_id))
