"""Geofence arrival validation (Part 9) -- suggestion/arrival UX only. This never creates a
Retailer Visit or an Attendance record; the actual persisted check-in remains
retailer_visit_service.check_in, which independently recomputes its own distance."""

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.doctor_practice import DoctorPracticeLocation
from app.models.master import Retailer
from app.models.user import User
from app.schemas.geofence import GeofenceValidateRequest, GeofenceValidateResponse
from app.services import geo_service
from app.services.audit_service import audit
from app.services.location_intelligence_service import get_or_create_settings, resolve_geofence_radius
from app.services.location_visibility_service import scoped_territory_ids


async def validate_arrival(db: AsyncSession, actor: User, payload: GeofenceValidateRequest, request=None) -> GeofenceValidateResponse:
    settings = await get_or_create_settings(db, actor.company_id)
    scope = await scoped_territory_ids(db, actor)

    if payload.entity_type == "retailer":
        entity = await db.get(Retailer, payload.entity_id)
        valid = entity is not None and entity.company_id == actor.company_id and not entity.is_deleted
        in_scope = valid and (scope is None or entity.territory_id in scope)
        if not valid or not in_scope:
            # Rule: never leak whether an out-of-scope record exists -- same 404 either way.
            raise HTTPException(404, "Retailer not found")
        if entity.latitude is None or entity.longitude is None:
            raise HTTPException(422, "This retailer has no verified GPS location configured yet.")
        entity_lat, entity_lon = float(entity.latitude), float(entity.longitude)
        radius = resolve_geofence_radius(entity.geofence_radius_meters, settings.default_retailer_geofence_radius_meters)
        entity_label = entity.name
    else:
        entity = await db.get(DoctorPracticeLocation, payload.entity_id)
        valid = entity is not None and entity.company_id == actor.company_id and not entity.is_deleted
        in_scope = valid and (scope is None or entity.territory_id in scope)
        if not valid or not in_scope:
            raise HTTPException(404, "Doctor practice location not found")
        if entity.latitude is None or entity.longitude is None:
            raise HTTPException(422, "This practice location has no GPS location configured yet.")
        entity_lat, entity_lon = float(entity.latitude), float(entity.longitude)
        radius = resolve_geofence_radius(entity.geofence_radius_meters, settings.default_doctor_geofence_radius_meters)
        entity_label = entity.clinic_name or "Practice Location"

    distance = geo_service.haversine_distance_meters(payload.latitude, payload.longitude, entity_lat, entity_lon)
    inside_geofence = distance <= radius
    accuracy_acceptable = payload.accuracy_meters <= float(settings.minimum_acceptable_accuracy_meters)
    can_check_in = inside_geofence and accuracy_acceptable

    warning: str | None = None
    if not accuracy_acceptable:
        warning = f"GPS accuracy ({payload.accuracy_meters:.0f}m) is worse than the acceptable threshold ({float(settings.minimum_acceptable_accuracy_meters):.0f}m)."
    elif not inside_geofence:
        warning = f"You are {distance:.0f}m away, outside the {radius:.0f}m arrival radius."

    # Audit only confirmed arrivals -- auditing every out-of-range probe as an MR walks toward
    # a location would be excessive noise for a UX-only endpoint (rule 9: "without creating
    # excessive audit noise").
    if can_check_in:
        await audit(
            db, actor.company_id, actor.id, payload.entity_type, entity.id, "geofence.arrival_confirmed",
            after={"distance_meters": round(distance, 1), "allowed_radius_meters": radius},
            request=request, entity_label=entity_label,
        )

    return GeofenceValidateResponse(
        entity_type=payload.entity_type,
        entity_id=payload.entity_id,
        distance_meters=round(distance, 1),
        allowed_radius_meters=radius,
        inside_geofence=inside_geofence,
        accuracy_acceptable=accuracy_acceptable,
        can_check_in=can_check_in,
        warning=warning,
    )
