import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.api.routers.crud_factory import crud_router
from app.models.master import Retailer
from app.models.user import User
from app.repositories.masters import retailer_repo
from app.schemas.master import RetailerCreate, RetailerRead, RetailerUpdate
from app.schemas.master_request import MasterRequestActionResult
from app.schemas.retailer_location import RetailerLocationUpdateRequest
from app.services.retailer_location_service import request_retailer_location_update, validate_retailer_payload

router = crud_router("/retailers", "retailers", Retailer, retailer_repo, RetailerCreate, RetailerUpdate, RetailerRead, extra_validate=validate_retailer_payload)


@router.post("/{retailer_id}/location-update-requests", response_model=MasterRequestActionResult)
async def request_retailer_location_update_route(
    retailer_id: uuid.UUID,
    data: RetailerLocationUpdateRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await request_retailer_location_update(
        db,
        actor=user,
        retailer_id=retailer_id,
        latitude=data.latitude,
        longitude=data.longitude,
        location_accuracy_meters=data.location_accuracy_meters,
        location_source=data.location_source,
        reason=data.reason,
        request=request,
    )
    await db.commit()
    return result
