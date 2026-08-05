"""Reusable location-visibility scope service for Nearby Retailers / Nearby Doctors.

Deliberately built on top of the existing organization_service.visible_user_ids and
EmployeeTerritoryAssignment/User.territory_id -- no new assignment system. There is no
EmployeeBeatAssignment model and no beat_id on User in this codebase, so beats cannot be
used as a security scope; `beat_id` in the Nearby API is a candidate-narrowing filter over
an already territory-scoped result set, never a visibility boundary on its own.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.models.workforce import EmployeeTerritoryAssignment
from app.services.organization_service import visible_user_ids


async def scoped_territory_ids(db: AsyncSession, actor: User) -> set[uuid.UUID] | None:
    """Territory ids `actor` may see nearby recommendations for.

    Returns None for company admins/super admins (unscoped -- company-wide, still filtered by
    company_id everywhere it's used). Returns an empty set when the actor has no visible team
    and no assigned territory of their own (callers must treat this as "show nothing", not
    "show everything").
    """
    user_scope = await visible_user_ids(db, actor)
    if user_scope is None:
        return None
    if not user_scope:
        return set()

    territory_ids: set[uuid.UUID] = set()

    own_territories = (
        await db.execute(select(User.territory_id).where(User.id.in_(user_scope), User.territory_id.is_not(None)))
    ).scalars().all()
    territory_ids.update(own_territories)

    assigned_territories = (
        await db.execute(
            select(EmployeeTerritoryAssignment.territory_id).where(
                EmployeeTerritoryAssignment.user_id.in_(user_scope),
                EmployeeTerritoryAssignment.is_active.is_(True),
            )
        )
    ).scalars().all()
    territory_ids.update(assigned_territories)

    return territory_ids
