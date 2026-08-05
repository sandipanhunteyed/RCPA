"""location_intelligence

Revision ID: 0028_location_intelligence
Revises: 0027_master_corrections
Create Date: 2026-08-05

Adds the additive spatial/GPS foundation for the Nearby Retailers / Nearby Doctors phase.

PostGIS is not available in this environment (no postgis extension enabled anywhere in this
project's history, no geoalchemy2/shapely dependency, the Docker Postgres image is plain
postgres:16-alpine, and the test suite runs on SQLite). Per the phase spec's explicit
fallback allowance, this migration does NOT add geography(Point, 4326) columns or GiST
indexes. Instead it adds plain latitude/longitude columns (matching Retailer's existing
Numeric(9, 6) convention) plus composite (company_id, latitude, longitude) B-tree indexes
that the application layer uses as a bounding-box pre-filter before an exact haversine
calculation in Python (see app/services/geo_service.bounding_box and
app/services/nearby_service.py). PostGIS remains the target for a future environment that
has it; swapping in real ST_DWithin/ST_Distance later only requires changing
nearby_service's query construction, not this schema.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0028_location_intelligence"
down_revision = "0027_master_corrections"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Retailer: per-record arrival-geofence override (falls back to company default).
    op.add_column("retailers", sa.Column("geofence_radius_meters", sa.Numeric(10, 2), nullable=True))
    op.create_index("ix_retailers_company_lat_lon", "retailers", ["company_id", "latitude", "longitude"])

    # DoctorPracticeLocation: full GPS foundation, mirroring Retailer's existing GPS columns.
    op.add_column("doctor_practice_locations", sa.Column("latitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("longitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_accuracy_meters", sa.Numeric(10, 2), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_source", sa.String(length=20), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_captured_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_captured_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_verification_status", sa.String(length=20), nullable=True, server_default="unverified"))
    op.add_column("doctor_practice_locations", sa.Column("geofence_radius_meters", sa.Numeric(10, 2), nullable=True))
    op.create_index("ix_doctor_practice_locations_location_captured_by", "doctor_practice_locations", ["location_captured_by"])
    op.create_index("ix_doctor_practice_locations_company_lat_lon", "doctor_practice_locations", ["company_id", "latitude", "longitude"])

    # Company-scoped Location Intelligence settings (one row per company, created lazily).
    op.create_table(
        "location_intelligence_settings",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("nearby_suggestions_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("default_search_radius_meters", sa.Numeric(10, 2), nullable=False, server_default="3000"),
        sa.Column("maximum_search_radius_meters", sa.Numeric(10, 2), nullable=False, server_default="10000"),
        sa.Column("maximum_result_count", sa.Integer(), nullable=False, server_default="50"),
        sa.Column("default_retailer_geofence_radius_meters", sa.Numeric(10, 2), nullable=False, server_default="150"),
        sa.Column("default_doctor_geofence_radius_meters", sa.Numeric(10, 2), nullable=False, server_default="150"),
        sa.Column("minimum_acceptable_accuracy_meters", sa.Numeric(10, 2), nullable=False, server_default="100"),
        sa.Column("include_visited_today", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("prioritize_unvisited", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("prioritize_doctor_schedule", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("prioritize_due_followups", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("prioritize_pending_order_followups", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("allow_unverified_locations", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("recommendation_refresh_distance_meters", sa.Numeric(10, 2), nullable=False, server_default="200"),
        sa.Column("notification_cooldown_minutes", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("background_suggestions_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_location_intelligence_settings")),
        sa.UniqueConstraint("company_id", name="uq_location_intelligence_settings_company"),
    )
    op.create_index("ix_location_intelligence_settings_company_id", "location_intelligence_settings", ["company_id"])


def downgrade() -> None:
    op.drop_index("ix_location_intelligence_settings_company_id", table_name="location_intelligence_settings")
    op.drop_table("location_intelligence_settings")

    op.drop_index("ix_doctor_practice_locations_company_lat_lon", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_location_captured_by", table_name="doctor_practice_locations")
    op.drop_column("doctor_practice_locations", "geofence_radius_meters")
    op.drop_column("doctor_practice_locations", "location_verification_status")
    op.drop_column("doctor_practice_locations", "location_captured_by")
    op.drop_column("doctor_practice_locations", "location_captured_at")
    op.drop_column("doctor_practice_locations", "location_source")
    op.drop_column("doctor_practice_locations", "location_accuracy_meters")
    op.drop_column("doctor_practice_locations", "longitude")
    op.drop_column("doctor_practice_locations", "latitude")

    op.drop_index("ix_retailers_company_lat_lon", table_name="retailers")
    op.drop_column("retailers", "geofence_radius_meters")
