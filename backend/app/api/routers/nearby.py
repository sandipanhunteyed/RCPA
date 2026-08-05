import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.schemas.nearby import NearbyQueryParams, NearbyRecommendationResponse
from app.services.nearby_service import get_nearby_recommendations

router = APIRouter(prefix="/nearby", tags=["nearby"])


@router.get("/recommendations", response_model=NearbyRecommendationResponse)
async def nearby_recommendations(
    latitude: float = Query(...),
    longitude: float = Query(...),
    accuracy_meters: float = Query(...),
    radius_meters: float | None = Query(default=None),
    entity_type: str = Query(default="all", pattern="^(all|retailer|doctor)$"),
    territory_id: uuid.UUID | None = Query(default=None),
    beat_id: uuid.UUID | None = Query(default=None),
    include_visited_today: bool | None = Query(default=None),
    available_now_only: bool = Query(default=False),
    limit: int | None = Query(default=None, ge=1),
    db: AsyncSession = Depends(db_session),
    user=Depends(require_permissions("nearby.view")),
) -> NearbyRecommendationResponse:
    params = NearbyQueryParams(
        latitude=latitude,
        longitude=longitude,
        accuracy_meters=accuracy_meters,
        radius_meters=radius_meters,
        entity_type=entity_type,  # type: ignore[arg-type]
        territory_id=territory_id,
        beat_id=beat_id,
        include_visited_today=include_visited_today,
        available_now_only=available_now_only,
        limit=limit,
    )
    return await get_nearby_recommendations(db, user, params)
