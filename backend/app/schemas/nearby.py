import datetime
import uuid
from typing import Literal

from pydantic import BaseModel


class NearbyQueryParams(BaseModel):
    latitude: float
    longitude: float
    accuracy_meters: float
    radius_meters: float | None = None
    entity_type: Literal["all", "retailer", "doctor"] = "all"
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    include_visited_today: bool | None = None
    available_now_only: bool = False
    limit: int | None = None


class NearbySearchMeta(BaseModel):
    latitude: float
    longitude: float
    accuracy_meters: float
    radius_meters: float


class NearbySummary(BaseModel):
    retailers: int = 0
    doctor_practice_locations: int = 0
    visited_today: int = 0
    available_doctors_now: int = 0


class NearbyItem(BaseModel):
    """One card in the Nearby feed. Retailer and doctor-practice-location results share this
    single flexible shape (rather than a discriminated union) so the frontend renders both
    kinds from one response without extra per-type schema branching -- fields that don't apply
    to a given entity_type are simply omitted (None), matching the response contract in the
    phase spec exactly."""

    entity_type: Literal["retailer", "doctor_practice_location"]
    entity_id: uuid.UUID
    name: str
    subtitle: str | None = None
    latitude: float
    longitude: float
    distance_meters: float
    geofence_radius_meters: float | None = None
    inside_geofence: bool
    territory_id: uuid.UUID | None = None
    territory_name: str | None = None
    beat_id: uuid.UUID | None = None
    beat_name: str | None = None
    visited_today: bool = False
    last_visit_at: datetime.datetime | None = None
    followup_due: bool = False
    pending_order_followup: bool = False
    recommendation_reason: str
    can_start_retailer_visit: bool = False

    # Doctor-practice-location-only fields.
    doctor_id: uuid.UUID | None = None
    doctor_name: str | None = None
    available_now: bool | None = None
    next_schedule_text: str | None = None

    # Admin/debug only -- never the primary reason shown to an MR (rule: show business
    # reasons, not a raw score). Included so /admin/location-intelligence or a future debug
    # view can inspect ranking without a second endpoint.
    debug_score: float | None = None


class NearbyRecommendationResponse(BaseModel):
    generated_at: datetime.datetime
    search: NearbySearchMeta
    summary: NearbySummary
    warnings: list[str] = []
    items: list[NearbyItem] = []
