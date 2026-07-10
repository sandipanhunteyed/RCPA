import httpx
from fastapi import Depends, HTTPException, Path
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.api.routers.crud_factory import crud_router
from app.models.master import Territory
from app.models.user import User
from app.repositories.masters import territory_repo
from app.schemas.master import TerritoryCreate, TerritoryPincodeLookup, TerritoryPincodeOption, TerritoryRead, TerritoryUpdate

router = crud_router("/territories", "territories", Territory, territory_repo, TerritoryCreate, TerritoryUpdate, TerritoryRead)


@router.get("/pincode/{pincode}", response_model=TerritoryPincodeLookup)
async def lookup_pincode(
    pincode: str = Path(..., pattern=r"^\d{6}$"),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> TerritoryPincodeLookup:
    del db, user
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(f"https://api.postalpincode.in/pincode/{pincode}")
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Pincode lookup failed") from exc

    payload = response.json()
    if not isinstance(payload, list) or not payload:
        raise HTTPException(status_code=502, detail="Unexpected pincode lookup response")

    offices = payload[0].get("PostOffice") or []
    options = [
        TerritoryPincodeOption(
            pincode=pincode,
            area=str(office.get("Name") or "").strip(),
            city=(office.get("Division") or office.get("Taluk") or office.get("Block") or office.get("District") or "") or None,
            district=(office.get("District") or "") or None,
            state=(office.get("State") or "") or None,
            region=(office.get("Region") or "") or None,
            zone=(office.get("Circle") or office.get("State") or "") or None,
        )
        for office in offices
        if str(office.get("Name") or "").strip()
    ]

    if not options:
        raise HTTPException(status_code=404, detail="No post office found for this pincode")

    primary = options[0]
    return TerritoryPincodeLookup(
        pincode=primary.pincode,
        area=primary.area,
        city=primary.city,
        district=primary.district,
        state=primary.state,
        region=primary.region,
        zone=primary.zone,
        options=options,
    )
