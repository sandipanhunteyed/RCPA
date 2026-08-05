"""Company-scoped Location Intelligence settings -- get-or-create + update, mirroring how
VisitTemplate is the existing precedent for one-row-per-company GPS/behavior configuration.
"""

import uuid
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.location_intelligence import LocationIntelligenceSettings
from app.models.user import User
from app.schemas.location_intelligence import LocationIntelligenceSettingsUpdate

# PostGIS is not available in this environment -- see migrations/versions/0028_location_intelligence.py.
# This is an environment fact, not a per-company setting, so it's a module constant surfaced
# read-only on the settings response rather than a column anyone can toggle.
POSTGIS_ENABLED = False
DISTANCE_CALCULATION_MODE = "haversine_fallback"


async def get_or_create_settings(db: AsyncSession, company_id: uuid.UUID) -> LocationIntelligenceSettings:
    settings = await db.scalar(select(LocationIntelligenceSettings).where(LocationIntelligenceSettings.company_id == company_id))
    if settings:
        return settings
    settings = LocationIntelligenceSettings(company_id=company_id)
    db.add(settings)
    await db.commit()
    await db.refresh(settings)
    return settings


async def update_settings(db: AsyncSession, actor: User, payload: LocationIntelligenceSettingsUpdate) -> LocationIntelligenceSettings:
    settings = await get_or_create_settings(db, actor.company_id)
    updates = payload.model_dump(exclude_unset=True)

    effective_default = updates.get("default_search_radius_meters", settings.default_search_radius_meters)
    effective_maximum = updates.get("maximum_search_radius_meters", settings.maximum_search_radius_meters)
    if effective_default is not None and effective_maximum is not None and Decimal(effective_default) > Decimal(effective_maximum):
        raise HTTPException(422, "default_search_radius_meters cannot exceed maximum_search_radius_meters")

    for field, value in updates.items():
        setattr(settings, field, value)

    await db.commit()
    await db.refresh(settings)
    return settings


def resolve_geofence_radius(entity_radius: Decimal | None, company_default: Decimal) -> float:
    """Location override wins, then the company default -- rule from Part 9."""
    if entity_radius is not None:
        return float(entity_radius)
    return float(company_default)
