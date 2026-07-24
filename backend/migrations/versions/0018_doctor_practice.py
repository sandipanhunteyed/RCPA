"""doctor practice locations and schedules

Revision ID: 0018_doctor_practice
Revises: 0017_master_request_engine
Create Date: 2026-07-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0018_doctor_practice"
down_revision = "0017_master_request_engine"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "doctor_practice_locations",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False),
        sa.Column("location_type", sa.String(length=40), nullable=False, server_default="clinic"),
        sa.Column("hospital_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("clinic_name", sa.String(length=180), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("pincode", sa.String(length=6), nullable=True),
        sa.Column("city", sa.String(length=120), nullable=True),
        sa.Column("district", sa.String(length=120), nullable=True),
        sa.Column("state", sa.String(length=120), nullable=True),
        sa.Column("contact_number", sa.String(length=32), nullable=True),
        sa.Column("appointment_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("consultation_fee", sa.Numeric(12, 2), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_doctor_practice_locations")),
    )
    op.create_index("ix_doctor_practice_locations_company_id", "doctor_practice_locations", ["company_id"])
    op.create_index("ix_doctor_practice_locations_doctor_id", "doctor_practice_locations", ["doctor_id"])
    op.create_index("ix_doctor_practice_locations_location_type", "doctor_practice_locations", ["location_type"])
    op.create_index("ix_doctor_practice_locations_hospital_id", "doctor_practice_locations", ["hospital_id"])
    op.create_index("ix_doctor_practice_locations_retailer_id", "doctor_practice_locations", ["retailer_id"])
    op.create_index("ix_doctor_practice_locations_territory_id", "doctor_practice_locations", ["territory_id"])
    op.create_index("ix_doctor_practice_locations_pincode", "doctor_practice_locations", ["pincode"])
    op.create_index("ix_doctor_practice_locations_company_doctor_active", "doctor_practice_locations", ["company_id", "doctor_id", "is_active", "is_deleted"])
    op.create_index("ix_doctor_practice_locations_company_territory", "doctor_practice_locations", ["company_id", "territory_id"])

    op.create_table(
        "doctor_practice_schedules",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("practice_location_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_practice_locations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("day_of_week", sa.SmallInteger(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("valid_from", sa.Date(), nullable=True),
        sa.Column("valid_to", sa.Date(), nullable=True),
        sa.Column("frequency", sa.String(length=20), nullable=False, server_default="weekly"),
        sa.Column("appointment_notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_doctor_practice_schedules")),
        sa.CheckConstraint("day_of_week >= 0 AND day_of_week <= 6", name="ck_doctor_practice_schedules_day_of_week"),
        sa.CheckConstraint("end_time > start_time", name="ck_doctor_practice_schedules_time_range"),
    )
    op.create_index("ix_doctor_practice_schedules_company_id", "doctor_practice_schedules", ["company_id"])
    op.create_index("ix_doctor_practice_schedules_practice_location_id", "doctor_practice_schedules", ["practice_location_id"])
    op.create_index("ix_doctor_practice_schedules_company_location_active", "doctor_practice_schedules", ["company_id", "practice_location_id", "is_active", "is_deleted"])
    op.create_index("ix_doctor_practice_schedules_location_day", "doctor_practice_schedules", ["practice_location_id", "day_of_week"])


def downgrade() -> None:
    op.drop_index("ix_doctor_practice_schedules_location_day", table_name="doctor_practice_schedules")
    op.drop_index("ix_doctor_practice_schedules_company_location_active", table_name="doctor_practice_schedules")
    op.drop_index("ix_doctor_practice_schedules_practice_location_id", table_name="doctor_practice_schedules")
    op.drop_index("ix_doctor_practice_schedules_company_id", table_name="doctor_practice_schedules")
    op.drop_table("doctor_practice_schedules")

    op.drop_index("ix_doctor_practice_locations_company_territory", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_company_doctor_active", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_pincode", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_territory_id", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_retailer_id", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_hospital_id", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_location_type", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_doctor_id", table_name="doctor_practice_locations")
    op.drop_index("ix_doctor_practice_locations_company_id", table_name="doctor_practice_locations")
    op.drop_table("doctor_practice_locations")
