import asyncio
import json
import urllib.request
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.schemas.geofence import GeofenceValidateRequest, GeofenceValidateResponse
from app.services.geofence_service import validate_arrival

router = APIRouter(prefix="/geofence", tags=["geofence"])
_REVERSE_CACHE: dict[tuple[float, float], dict[str, str | None]] = {}


def _fetch_nominatim(lat: float, lon: float) -> dict[str, str | None]:
    key = (round(lat, 4), round(lon, 4))
    if key in _REVERSE_CACHE:
        return _REVERSE_CACHE[key]
    url = f"https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat={lat}&lon={lon}&zoom=18&addressdetails=1"
    req = urllib.request.Request(url, headers={"User-Agent": "RCPA-Field-Suite/1.0 (contact@rcpa.local)"})
    try:
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        addr = data.get("address") or {}
        parts = [
            addr.get("road") or addr.get("neighbourhood") or addr.get("suburb"),
            addr.get("suburb") or addr.get("city_district") or addr.get("town"),
            addr.get("city") or addr.get("state_district") or addr.get("county"),
            addr.get("state"),
            addr.get("postcode"),
        ]
        deduped: list[str] = []
        for p in parts:
            if p and p not in deduped:
                deduped.append(str(p))
        short_addr = ", ".join(deduped) or data.get("display_name") or f"{lat:.5f}, {lon:.5f}"
        city = addr.get("city") or addr.get("town") or addr.get("village") or addr.get("state_district")
        res = {
            "address": short_addr,
            "city": str(city) if city else None,
            "state": str(addr.get("state")) if addr.get("state") else None,
            "postcode": str(addr.get("postcode")) if addr.get("postcode") else None,
            "display_name": str(data.get("display_name") or short_addr),
        }
        _REVERSE_CACHE[key] = res
        return res
    except Exception:
        return {
            "address": f"{lat:.5f}, {lon:.5f}",
            "city": None,
            "state": None,
            "postcode": None,
            "display_name": f"{lat:.5f}, {lon:.5f}",
        }


@router.get("/reverse-geocode")
async def reverse_geocode(
    lat: float = Query(...),
    lon: float = Query(...),
    _user=Depends(current_user),
) -> dict[str, str | None]:
    return await asyncio.to_thread(_fetch_nominatim, lat, lon)


@router.post("/validate-arrival", response_model=GeofenceValidateResponse)
async def geofence_validate_arrival(
    payload: GeofenceValidateRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user=Depends(require_permissions("nearby.view")),
) -> GeofenceValidateResponse:
    return await validate_arrival(db, user, payload, request=request)
