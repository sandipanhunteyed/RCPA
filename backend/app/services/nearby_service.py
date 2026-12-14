"""Nearby Retailers / Nearby Doctors recommendation engine (Parts 5-8).

Queries Retailers and Doctor Practice Locations separately (each with its own indexed
bounding-box pre-filter -- see geo_service.bounding_box), enriches them in bulk (visited-today,
pending-order-followup, schedule availability), then combines and ranks the results. No
per-row queries in a loop.

Two ranking factors named in the phase spec are intentionally not implemented:
- "due follow-up": the Reminder model has no entity_type/entity_id link to a specific
  Retailer or Doctor Practice Location row (reminders assign to users/roles/territories),
  so there is no reliable source to compute "this retailer has a follow-up due". Rather than
  invent one, `followup_due` is always False and does not contribute to scoring.
- "priority retailer/doctor category": no priority/category field exists on Retailer or
  DoctorPracticeLocation.
Both are still present on NearbyItem (as False) so the response contract matches the spec.
"""

import uuid
from datetime import date

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.master import Doctor, Retailer, Territory
from app.models.order import Order, OrderStatus
from app.models.retailer_visit import RetailerVisit, VisitStatus
from app.models.user import RoleCode, User
from app.schemas.nearby import NearbyItem, NearbyQueryParams, NearbyRecommendationResponse, NearbySearchMeta, NearbySummary
from app.services import geo_service
from app.services.doctor_schedule_service import evaluate_schedule, local_now
from app.services.location_intelligence_service import get_or_create_settings, resolve_geofence_radius
from app.services.location_visibility_service import scoped_territory_ids

# Distance-score falloff is linear from full marks at 0m to 0 marks at the search radius --
# simple and transparent, matching "server-side ranking service" / "transparent" from Part 8.
DISTANCE_WEIGHT = 40.0
DOCTOR_SCHEDULE_WEIGHT = 25.0
NOT_VISITED_WEIGHT = 10.0
PENDING_ORDER_WEIGHT = 5.0
GEOFENCE_WEIGHT = 5.0


async def _retailer_candidates(
    db: AsyncSession, actor: User, *, lat: float, lon: float, radius: float,
    scope: set[uuid.UUID] | None, params: NearbyQueryParams, verified_only: bool,
) -> list[Retailer]:
    if scope is not None and not scope:
        return []
    min_lat, max_lat, min_lon, max_lon = geo_service.bounding_box(lat, lon, radius)
    conditions = [
        Retailer.company_id == actor.company_id,
        Retailer.is_active.is_(True),
        Retailer.is_deleted.is_(False),
        Retailer.latitude.is_not(None),
        Retailer.longitude.is_not(None),
        Retailer.latitude >= min_lat, Retailer.latitude <= max_lat,
        Retailer.longitude >= min_lon, Retailer.longitude <= max_lon,
    ]
    if scope is not None:
        conditions.append(Retailer.territory_id.in_(scope))
    if params.territory_id:
        conditions.append(Retailer.territory_id == params.territory_id)
    if params.beat_id:
        conditions.append(Retailer.beat_id == params.beat_id)
    if verified_only:
        conditions.append(Retailer.location_verification_status.in_(list(geo_service.VALID_VERIFICATION_STATUSES - {"unverified", "disputed"})))
    rows = await db.execute(select(Retailer).where(*conditions))
    return list(rows.scalars().all())


async def _practice_location_candidates(
    db: AsyncSession, actor: User, *, lat: float, lon: float, radius: float,
    scope: set[uuid.UUID] | None, params: NearbyQueryParams, verified_only: bool,
) -> list[DoctorPracticeLocation]:
    if scope is not None and not scope:
        return []
    min_lat, max_lat, min_lon, max_lon = geo_service.bounding_box(lat, lon, radius)
    conditions = [
        DoctorPracticeLocation.company_id == actor.company_id,
        DoctorPracticeLocation.is_active.is_(True),
        DoctorPracticeLocation.is_deleted.is_(False),
        DoctorPracticeLocation.latitude.is_not(None),
        DoctorPracticeLocation.longitude.is_not(None),
        DoctorPracticeLocation.latitude >= min_lat, DoctorPracticeLocation.latitude <= max_lat,
        DoctorPracticeLocation.longitude >= min_lon, DoctorPracticeLocation.longitude <= max_lon,
    ]
    if scope is not None:
        conditions.append(DoctorPracticeLocation.territory_id.in_(scope))
    if params.territory_id:
        conditions.append(DoctorPracticeLocation.territory_id == params.territory_id)
    # No beat_id column exists on DoctorPracticeLocation -- the beat filter simply doesn't
    # narrow doctor results (Part 4: "do not invent a beat").
    if verified_only:
        conditions.append(DoctorPracticeLocation.location_verification_status.in_(list(geo_service.VALID_VERIFICATION_STATUSES - {"unverified", "disputed"})))
    rows = await db.execute(select(DoctorPracticeLocation).where(*conditions))
    return list(rows.scalars().all())


def _retailer_reason(*, pending_order_followup: bool, visited_today: bool) -> str:
    if pending_order_followup:
        return "Pending order follow-up"
    if not visited_today:
        return "Nearby assigned retailer not visited today"
    return "Nearby assigned retailer, already visited today"


def _doctor_reason(*, available_now: bool, next_schedule_text: str) -> str:
    if available_now:
        return "Doctor is scheduled at this nearby location"
    if next_schedule_text == "Schedule not configured":
        return "Nearby doctor location -- schedule not configured"
    return f"Doctor scheduled {next_schedule_text}"


def _score_item(item: NearbyItem, *, radius: float, settings) -> float:
    score = max(0.0, DISTANCE_WEIGHT * (1 - (item.distance_meters / radius))) if radius > 0 else 0.0
    if item.entity_type == "doctor_practice_location" and settings.prioritize_doctor_schedule and item.available_now:
        score += DOCTOR_SCHEDULE_WEIGHT
    if settings.prioritize_unvisited and not item.visited_today:
        score += NOT_VISITED_WEIGHT
    if settings.prioritize_pending_order_followups and item.pending_order_followup:
        score += PENDING_ORDER_WEIGHT
    if item.inside_geofence:
        score += GEOFENCE_WEIGHT
    return round(score, 2)


async def get_nearby_recommendations(db: AsyncSession, actor: User, params: NearbyQueryParams) -> NearbyRecommendationResponse:
    settings = await get_or_create_settings(db, actor.company_id)
    if not settings.nearby_suggestions_enabled:
        raise HTTPException(422, "Nearby suggestions are disabled for this company. Contact your administrator.")

    try:
        latitude = geo_service.validate_latitude(params.latitude)
        longitude = geo_service.validate_longitude(params.longitude)
        accuracy_meters = geo_service.validate_accuracy_meters(params.accuracy_meters)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    warnings: list[str] = []
    min_accuracy = float(settings.minimum_acceptable_accuracy_meters)
    hard_limit = max(min_accuracy * 10, 2000.0)
    if accuracy_meters > hard_limit:
        raise HTTPException(422, f"GPS accuracy ({accuracy_meters:.0f}m) is too poor to generate reliable nearby recommendations. Move to an open area and try again.")
    if accuracy_meters > min_accuracy:
        warnings.append(f"GPS accuracy ({accuracy_meters:.0f}m) is worse than the recommended {min_accuracy:.0f}m -- distances may be imprecise.")

    max_radius = float(settings.maximum_search_radius_meters)
    radius = float(params.radius_meters) if params.radius_meters else float(settings.default_search_radius_meters)
    if radius > max_radius:
        raise HTTPException(422, f"radius_meters cannot exceed the company maximum of {max_radius:.0f}m")
    if radius <= 0:
        raise HTTPException(422, "radius_meters must be greater than 0")

    max_results = int(settings.maximum_result_count)
    limit = params.limit if params.limit else max_results
    if limit > max_results:
        raise HTTPException(422, f"limit cannot exceed the company maximum of {max_results}")

    scope = await scoped_territory_ids(db, actor)
    role_code = actor.role.code if actor.role else None
    verified_only = role_code == RoleCode.FIELD_STAFF.value or not settings.allow_unverified_locations

    items: list[NearbyItem] = []
    territory_ids_needed: set[uuid.UUID] = set()
    beat_ids_needed: set[uuid.UUID] = set()

    if params.entity_type in ("all", "retailer"):
        retailers = await _retailer_candidates(db, actor, lat=latitude, lon=longitude, radius=radius, scope=scope, params=params, verified_only=verified_only)
        retailer_ids = [r.id for r in retailers]

        today: date = local_now().date()
        visited_ids: set[uuid.UUID] = set()
        pending_order_ids: set[uuid.UUID] = set()
        if retailer_ids:
            visited_ids = set((await db.execute(
                select(RetailerVisit.retailer_id).where(
                    RetailerVisit.retailer_id.in_(retailer_ids),
                    RetailerVisit.mr_user_id == actor.id,
                    RetailerVisit.visit_date == today,
                    RetailerVisit.status != VisitStatus.CANCELLED.value,
                )
            )).scalars().all())
            pending_order_ids = set((await db.execute(
                select(Order.retailer_id).where(
                    Order.company_id == actor.company_id,
                    Order.retailer_id.in_(retailer_ids),
                    Order.status.in_([OrderStatus.PENDING.value, OrderStatus.CONFIRMED.value]),
                )
            )).scalars().all())

        include_visited = params.include_visited_today if params.include_visited_today is not None else settings.include_visited_today
        for retailer in retailers:
            distance = geo_service.haversine_distance_meters(latitude, longitude, retailer.latitude, retailer.longitude)
            if distance > radius:
                continue
            visited_today = retailer.id in visited_ids
            if visited_today and not include_visited:
                continue
            geofence_radius = resolve_geofence_radius(retailer.geofence_radius_meters, settings.default_retailer_geofence_radius_meters)
            pending_order_followup = retailer.id in pending_order_ids
            if retailer.territory_id:
                territory_ids_needed.add(retailer.territory_id)
            if retailer.beat_id:
                beat_ids_needed.add(retailer.beat_id)
            items.append(NearbyItem(
                entity_type="retailer",
                entity_id=retailer.id,
                name=retailer.name,
                latitude=float(retailer.latitude),
                longitude=float(retailer.longitude),
                distance_meters=round(distance, 1),
                geofence_radius_meters=geofence_radius,
                inside_geofence=distance <= geofence_radius,
                territory_id=retailer.territory_id,
                beat_id=retailer.beat_id,
                visited_today=visited_today,
                followup_due=False,
                pending_order_followup=pending_order_followup,
                recommendation_reason=_retailer_reason(pending_order_followup=pending_order_followup, visited_today=visited_today),
                can_start_retailer_visit=True,
            ))

    if params.entity_type in ("all", "doctor"):
        locations = await _practice_location_candidates(db, actor, lat=latitude, lon=longitude, radius=radius, scope=scope, params=params, verified_only=verified_only)
        doctor_ids = [loc.doctor_id for loc in locations]
        doctor_names: dict[uuid.UUID, str] = {}
        if doctor_ids:
            doctor_rows = await db.execute(select(Doctor.id, Doctor.name).where(Doctor.id.in_(doctor_ids)))
            doctor_names = dict(doctor_rows.all())

        now = local_now()
        for location in locations:
            distance = geo_service.haversine_distance_meters(latitude, longitude, location.latitude, location.longitude)
            if distance > radius:
                continue
            availability = evaluate_schedule(location.schedules, now=now)
            if params.available_now_only and not availability.available_now:
                continue
            geofence_radius = resolve_geofence_radius(location.geofence_radius_meters, settings.default_doctor_geofence_radius_meters)
            if location.territory_id:
                territory_ids_needed.add(location.territory_id)
            items.append(NearbyItem(
                entity_type="doctor_practice_location",
                entity_id=location.id,
                doctor_id=location.doctor_id,
                doctor_name=doctor_names.get(location.doctor_id, "Doctor"),
                name=location.clinic_name or "Practice Location",
                subtitle=availability.subtitle,
                latitude=float(location.latitude),
                longitude=float(location.longitude),
                distance_meters=round(distance, 1),
                geofence_radius_meters=geofence_radius,
                inside_geofence=distance <= geofence_radius,
                territory_id=location.territory_id,
                available_now=availability.available_now,
                next_schedule_text=availability.next_schedule_text,
                # No Doctor Visit/Doctor Call workflow exists in this codebase (Part 12) --
                # there is no record source to determine whether this location was "visited"
                # today, so this always reports False rather than guessing.
                visited_today=False,
                followup_due=False,
                pending_order_followup=False,
                recommendation_reason=_doctor_reason(available_now=availability.available_now, next_schedule_text=availability.next_schedule_text),
                can_start_retailer_visit=False,
            ))

    territory_names: dict[uuid.UUID, str] = {}
    beat_names: dict[uuid.UUID, str] = {}
    if territory_ids_needed:
        rows = await db.execute(select(Territory.id, Territory.name).where(Territory.id.in_(territory_ids_needed)))
        territory_names = dict(rows.all())
    if beat_ids_needed:
        rows = await db.execute(select(Beat.id, Beat.name).where(Beat.id.in_(beat_ids_needed)))
        beat_names = dict(rows.all())

    for item in items:
        if item.territory_id:
            item.territory_name = territory_names.get(item.territory_id)
        if item.beat_id:
            item.beat_name = beat_names.get(item.beat_id)
        if item.subtitle is None:
            item.subtitle = item.beat_name or item.territory_name
        item.debug_score = _score_item(item, radius=radius, settings=settings)

    items.sort(key=lambda entry: (-(entry.debug_score or 0.0), entry.distance_meters))
    ranked = items[:limit]

    summary = NearbySummary(
        retailers=sum(1 for item in ranked if item.entity_type == "retailer"),
        doctor_practice_locations=sum(1 for item in ranked if item.entity_type == "doctor_practice_location"),
        visited_today=sum(1 for item in ranked if item.visited_today),
        available_doctors_now=sum(1 for item in ranked if item.entity_type == "doctor_practice_location" and item.available_now),
    )

    return NearbyRecommendationResponse(
        generated_at=utcnow(),
        search=NearbySearchMeta(latitude=latitude, longitude=longitude, accuracy_meters=accuracy_meters, radius_meters=radius),
        summary=summary,
        warnings=warnings,
        items=ranked,
    )
