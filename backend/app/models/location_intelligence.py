import uuid
from decimal import Decimal

from sqlalchemy import Boolean, ForeignKey, Integer, Numeric
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin

# Sensible out-of-the-box defaults -- not fabricated business rules, just starting points an
# admin can change immediately from /admin/location-intelligence. Kept as module constants so
# the service layer and the migration's server_default stay in sync with one source of truth.
DEFAULT_SEARCH_RADIUS_METERS = 3000
DEFAULT_MAXIMUM_SEARCH_RADIUS_METERS = 10000
DEFAULT_MAXIMUM_RESULT_COUNT = 50
DEFAULT_RETAILER_GEOFENCE_RADIUS_METERS = 150
DEFAULT_DOCTOR_GEOFENCE_RADIUS_METERS = 150
DEFAULT_MINIMUM_ACCEPTABLE_ACCURACY_METERS = 100
DEFAULT_RECOMMENDATION_REFRESH_DISTANCE_METERS = 200
DEFAULT_NOTIFICATION_COOLDOWN_MINUTES = 30


class LocationIntelligenceSettings(UUIDMixin, TimestampMixin, Base):
    """One row per company -- mirrors the VisitTemplate precedent for company-scoped GPS
    policy configuration (models/visit_template.py) rather than inventing a new generic
    settings pattern. Created lazily on first read/write by location_intelligence_service."""

    __tablename__ = "location_intelligence_settings"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), unique=True, index=True)

    nearby_suggestions_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    default_search_radius_meters: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=DEFAULT_SEARCH_RADIUS_METERS)
    maximum_search_radius_meters: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=DEFAULT_MAXIMUM_SEARCH_RADIUS_METERS)
    maximum_result_count: Mapped[int] = mapped_column(Integer, default=DEFAULT_MAXIMUM_RESULT_COUNT)
    default_retailer_geofence_radius_meters: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=DEFAULT_RETAILER_GEOFENCE_RADIUS_METERS)
    default_doctor_geofence_radius_meters: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=DEFAULT_DOCTOR_GEOFENCE_RADIUS_METERS)
    minimum_acceptable_accuracy_meters: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=DEFAULT_MINIMUM_ACCEPTABLE_ACCURACY_METERS)
    include_visited_today: Mapped[bool] = mapped_column(Boolean, default=True)
    prioritize_unvisited: Mapped[bool] = mapped_column(Boolean, default=True)
    prioritize_doctor_schedule: Mapped[bool] = mapped_column(Boolean, default=True)
    prioritize_due_followups: Mapped[bool] = mapped_column(Boolean, default=True)
    prioritize_pending_order_followups: Mapped[bool] = mapped_column(Boolean, default=True)
    # Defaults False -- Field Staff/MR recommendations are "only verified locations by
    # default" per the phase spec's per-role scope description; an admin opts in to widen it.
    allow_unverified_locations: Mapped[bool] = mapped_column(Boolean, default=False)
    # Reserved for a future background-refresh phase -- not read by any request in this phase
    # (there is no background tracking loop to consult them). Stored now so the setting exists
    # once that phase is built, instead of a later migration + UI change.
    recommendation_refresh_distance_meters: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=DEFAULT_RECOMMENDATION_REFRESH_DISTANCE_METERS)
    notification_cooldown_minutes: Mapped[int] = mapped_column(Integer, default=DEFAULT_NOTIFICATION_COOLDOWN_MINUTES)
    # Always False in this phase; see rule "Do not implement background location permissions or
    # continuous tracking." Exposed as a stored, visibly-disabled toggle rather than hidden.
    background_suggestions_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
