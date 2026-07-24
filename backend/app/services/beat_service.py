from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Territory
from app.models.user import User


async def validate_beat_payload(db: AsyncSession, user: User, payload: dict[str, Any]) -> None:
    """extra_validate hook for the Beat crud_router: a beat must always resolve to an
    existing, company-scoped Territory -- Beat belongs to Territory is structural, not optional."""
    territory_id = payload.get("territory_id")
    if not territory_id:
        raise HTTPException(422, "territory_id is required")
    territory = await db.scalar(select(Territory).where(Territory.id == territory_id, Territory.company_id == user.company_id, Territory.is_deleted.is_(False)))
    if not territory:
        raise HTTPException(404, "Territory not found for this company")
