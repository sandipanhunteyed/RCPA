from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import db_session, require_permissions
from app.schemas.geofence import GeofenceValidateRequest, GeofenceValidateResponse
from app.services.geofence_service import validate_arrival

router = APIRouter(prefix="/geofence", tags=["geofence"])


@router.post("/validate-arrival", response_model=GeofenceValidateResponse)
async def geofence_validate_arrival(
    payload: GeofenceValidateRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user=Depends(require_permissions("nearby.view")),
) -> GeofenceValidateResponse:
    return await validate_arrival(db, user, payload, request=request)
