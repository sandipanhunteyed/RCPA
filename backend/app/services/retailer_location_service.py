import uuid
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.beat import Beat
from app.models.master import Retailer
from app.models.master_request import MasterRequestType
from app.models.user import User
from app.schemas.master_request import MasterRequestActionResult, MasterRequestCreate
from app.services.master_request_service import create_request, submit_request


async def validate_retailer_payload(db: AsyncSession, user: User, payload: dict[str, Any]) -> None:
    """extra_validate hook for the Retailer crud_router: only guards the beat_id reference.
    GPS/location fields are intentionally absent from RetailerCreate/RetailerUpdate, so a
    normal create/update can never touch the verified master location."""
    beat_id = payload.get("beat_id")
    if beat_id:
        beat = await db.scalar(select(Beat).where(Beat.id == beat_id, Beat.company_id == user.company_id, Beat.is_deleted.is_(False)))
        if not beat:
            raise HTTPException(404, "Beat not found for this company")


async def request_retailer_location_update(
    db: AsyncSession,
    *,
    actor: User,
    retailer_id: uuid.UUID,
    latitude: Any,
    longitude: Any,
    location_accuracy_meters: Any = None,
    location_source: str,
    reason: str | None = None,
    request: Request | None = None,
) -> MasterRequestActionResult:
    """The only way a retailer's verified GPS location can change: create a
    RETAILER_LOCATION_UPDATE master request and submit it for admin review, reusing the
    existing Master Request engine end to end (duplicate detection, review, approval,
    notifications). Approval is what actually writes the new coordinates onto Retailer."""
    retailer = await db.scalar(select(Retailer).where(Retailer.id == retailer_id, Retailer.company_id == actor.company_id, Retailer.is_deleted.is_(False)))
    if not retailer:
        raise HTTPException(404, "Retailer not found")

    create_data = MasterRequestCreate(
        master_type=MasterRequestType.RETAILER_LOCATION_UPDATE,
        description=reason,
        values={
            "retailer_id": str(retailer_id),
            "latitude": latitude,
            "longitude": longitude,
            "location_accuracy_meters": location_accuracy_meters,
            "location_source": location_source,
        },
    )
    created = await create_request(db, actor=actor, data=create_data, request=request)
    return await submit_request(db, actor=actor, request_id=created.id, request=request)
