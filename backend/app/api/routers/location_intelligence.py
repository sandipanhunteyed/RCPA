from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import db_session, require_permissions
from app.schemas.location_intelligence import LocationIntelligenceSettingsRead, LocationIntelligenceSettingsUpdate
from app.services.location_intelligence_service import DISTANCE_CALCULATION_MODE, POSTGIS_ENABLED, get_or_create_settings, update_settings

router = APIRouter(prefix="/location-intelligence", tags=["location-intelligence"])


def _to_read_model(settings) -> LocationIntelligenceSettingsRead:
    read = LocationIntelligenceSettingsRead.model_validate(settings)
    read.postgis_enabled = POSTGIS_ENABLED
    read.distance_calculation_mode = DISTANCE_CALCULATION_MODE
    return read


@router.get("/settings", response_model=LocationIntelligenceSettingsRead)
async def get_settings(db: AsyncSession = Depends(db_session), user=Depends(require_permissions("location_intelligence.manage"))) -> LocationIntelligenceSettingsRead:
    settings = await get_or_create_settings(db, user.company_id)
    return _to_read_model(settings)


@router.put("/settings", response_model=LocationIntelligenceSettingsRead)
async def put_settings(
    payload: LocationIntelligenceSettingsUpdate,
    db: AsyncSession = Depends(db_session),
    user=Depends(require_permissions("location_intelligence.manage")),
) -> LocationIntelligenceSettingsRead:
    settings = await update_settings(db, user, payload)
    return _to_read_model(settings)
