import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.api.routers.crud_factory import crud_router
from app.models.master import Retailer
from app.models.user import User
from app.repositories.masters import retailer_repo
from app.schemas.common import Page
from app.schemas.master import RetailerCreate, RetailerRead, RetailerUpdate
from app.schemas.master_request import MasterRequestActionResult
from app.schemas.retailer_location import RetailerLocationUpdateRequest
from app.services.retailer_location_service import request_retailer_location_update, validate_retailer_payload

router = crud_router("/retailers", "retailers", Retailer, retailer_repo, RetailerCreate, RetailerUpdate, RetailerRead, extra_validate=validate_retailer_payload)


@router.get("/stockists", response_model=Page)
async def list_stockists_route(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    rows = list(
        (
            await db.scalars(
                select(Retailer)
                .where(
                    Retailer.company_id == user.company_id,
                    Retailer.is_deleted.is_(False),
                    Retailer.is_active.is_(True),
                    or_(Retailer.retailer_type.ilike("%stockist%"), Retailer.retailer_type.ilike("%distributor%")),
                )
                .order_by(Retailer.name.asc())
            )
        ).all()
    )
    items = [RetailerRead.model_validate(r).model_dump(mode="json") for r in rows]
    return Page(items=items, total=len(items), page=1, size=max(len(items), 20))


# Ensure static /stockists route matches before crud_router's /{item_id} UUID route.
router.routes.insert(0, router.routes.pop())


@router.get("/chemists", response_model=Page)
async def list_chemists_route(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    rows = list(
        (
            await db.scalars(
                select(Retailer)
                .where(
                    Retailer.company_id == user.company_id,
                    Retailer.is_deleted.is_(False),
                    Retailer.is_active.is_(True),
                    or_(
                        Retailer.retailer_type.is_(None),
                        ~(Retailer.retailer_type.ilike("%stockist%") | Retailer.retailer_type.ilike("%distributor%")),
                    ),
                )
                .order_by(Retailer.name.asc())
            )
        ).all()
    )
    items = [RetailerRead.model_validate(r).model_dump(mode="json") for r in rows]
    return Page(items=items, total=len(items), page=1, size=max(len(items), 20))


router.routes.insert(0, router.routes.pop())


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
