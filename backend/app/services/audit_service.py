import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditLog


async def audit(
    db: AsyncSession,
    company_id: uuid.UUID | None,
    actor_id: uuid.UUID | None,
    entity_type: str,
    entity_id: uuid.UUID | None,
    action: str,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> None:
    db.add(AuditLog(company_id=company_id, actor_id=actor_id, entity_type=entity_type, entity_id=entity_id, action=action, before=before, after=after))
