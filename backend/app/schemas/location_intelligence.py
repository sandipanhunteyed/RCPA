import uuid
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import ORMModel


class LocationIntelligenceSettingsRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    nearby_suggestions_enabled: bool
    default_search_radius_meters: Decimal
    maximum_search_radius_meters: Decimal
    maximum_result_count: int
    default_retailer_geofence_radius_meters: Decimal
    default_doctor_geofence_radius_meters: Decimal
    minimum_acceptable_accuracy_meters: Decimal
    include_visited_today: bool
    prioritize_unvisited: bool
    prioritize_doctor_schedule: bool
    prioritize_due_followups: bool
    prioritize_pending_order_followups: bool
    allow_unverified_locations: bool
    recommendation_refresh_distance_meters: Decimal
    notification_cooldown_minutes: int
    background_suggestions_enabled: bool
    # Environment facts, not persisted settings -- surfaced here so the admin page and System
    # Readiness can explain *why* nearby search runs on Haversine instead of PostGIS without a
    # second round-trip. See migrations/versions/0028_location_intelligence.py.
    postgis_enabled: bool = False
    distance_calculation_mode: str = "haversine_fallback"


class LocationIntelligenceSettingsUpdate(BaseModel):
    nearby_suggestions_enabled: bool | None = None
    default_search_radius_meters: Decimal | None = Field(default=None, gt=0)
    maximum_search_radius_meters: Decimal | None = Field(default=None, gt=0)
    maximum_result_count: int | None = Field(default=None, ge=1, le=500)
    default_retailer_geofence_radius_meters: Decimal | None = Field(default=None, ge=0)
    default_doctor_geofence_radius_meters: Decimal | None = Field(default=None, ge=0)
    minimum_acceptable_accuracy_meters: Decimal | None = Field(default=None, gt=0)
    include_visited_today: bool | None = None
    prioritize_unvisited: bool | None = None
    prioritize_doctor_schedule: bool | None = None
    prioritize_due_followups: bool | None = None
    prioritize_pending_order_followups: bool | None = None
    allow_unverified_locations: bool | None = None
    recommendation_refresh_distance_meters: Decimal | None = Field(default=None, gt=0)
    notification_cooldown_minutes: int | None = Field(default=None, ge=0)
    # background_suggestions_enabled is deliberately not settable here -- always False in this
    # phase (see LocationIntelligenceSettings model docstring / rule against background tracking).

    @model_validator(mode="after")
    def _radius_order(self) -> "LocationIntelligenceSettingsUpdate":
        if self.default_search_radius_meters is not None and self.maximum_search_radius_meters is not None:
            if self.default_search_radius_meters > self.maximum_search_radius_meters:
                raise ValueError("default_search_radius_meters cannot exceed maximum_search_radius_meters")
        return self

    @field_validator("*", mode="before")
    @classmethod
    def _empty_string_to_none(cls, value):
        return None if value == "" else value
