"""retailer visit core

Revision ID: 0021_retailer_visit_core
Revises: 0020_retailer_gps_foundation
Create Date: 2026-07-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0021_retailer_visit_core"
down_revision = "0020_retailer_gps_foundation"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "retailer_visits",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("visit_reference", sa.String(length=60), nullable=False),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True),
        sa.Column("mr_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("visit_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("contact_person", sa.String(length=160), nullable=True),
        sa.Column("visit_purpose", sa.String(length=160), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("check_in_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_in_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_in_accuracy_meters", sa.Numeric(10, 2), nullable=True),
        sa.Column("check_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_in_location_source", sa.String(length=20), nullable=True),
        sa.Column("check_in_permission_state", sa.String(length=20), nullable=True),
        sa.Column("check_in_heading", sa.Numeric(6, 2), nullable=True),
        sa.Column("check_in_speed", sa.Numeric(8, 2), nullable=True),
        sa.Column("check_in_altitude", sa.Numeric(8, 2), nullable=True),
        sa.Column("check_out_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_out_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_out_accuracy_meters", sa.Numeric(10, 2), nullable=True),
        sa.Column("check_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_out_location_source", sa.String(length=20), nullable=True),
        sa.Column("check_out_permission_state", sa.String(length=20), nullable=True),
        sa.Column("check_out_heading", sa.Numeric(6, 2), nullable=True),
        sa.Column("check_out_speed", sa.Numeric(8, 2), nullable=True),
        sa.Column("check_out_altitude", sa.Numeric(8, 2), nullable=True),
        sa.Column("retailer_distance_meters", sa.Numeric(10, 2), nullable=True),
        sa.Column("location_exception_reason", sa.Text(), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_retailer_visits")),
        sa.UniqueConstraint("company_id", "visit_reference", name="uq_retailer_visits_company_reference"),
    )
    op.create_index("ix_retailer_visits_company_id", "retailer_visits", ["company_id"])
    op.create_index("ix_retailer_visits_visit_reference", "retailer_visits", ["visit_reference"])
    op.create_index("ix_retailer_visits_retailer_id", "retailer_visits", ["retailer_id"])
    op.create_index("ix_retailer_visits_territory_id", "retailer_visits", ["territory_id"])
    op.create_index("ix_retailer_visits_beat_id", "retailer_visits", ["beat_id"])
    op.create_index("ix_retailer_visits_mr_user_id", "retailer_visits", ["mr_user_id"])
    op.create_index("ix_retailer_visits_visit_date", "retailer_visits", ["visit_date"])
    op.create_index("ix_retailer_visits_status", "retailer_visits", ["status"])
    op.create_index("ix_retailer_visits_company_status_date", "retailer_visits", ["company_id", "status", "visit_date"])
    op.create_index("ix_retailer_visits_company_mr_status", "retailer_visits", ["company_id", "mr_user_id", "status"])
    op.create_index("ix_retailer_visits_company_retailer_date", "retailer_visits", ["company_id", "retailer_id", "visit_date"])
    op.create_index("ix_retailer_visits_company_territory_status", "retailer_visits", ["company_id", "territory_id", "status"])
    op.create_index("ix_retailer_visits_company_beat_date", "retailer_visits", ["company_id", "beat_id", "visit_date"])

    op.create_table(
        "retailer_visit_products",
        sa.Column("retailer_visit_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailer_visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("stock_available", sa.Boolean(), nullable=True),
        sa.Column("current_stock_qty", sa.Numeric(12, 2), nullable=True),
        sa.Column("monthly_sale_qty", sa.Numeric(12, 2), nullable=True),
        sa.Column("purchase_qty", sa.Numeric(12, 2), nullable=True),
        sa.Column("retailer_order_qty", sa.Numeric(12, 2), nullable=True),
        sa.Column("estimated_prescription_count", sa.Integer(), nullable=True),
        sa.Column("mrp", sa.Numeric(12, 2), nullable=True),
        sa.Column("ptr", sa.Numeric(12, 2), nullable=True),
        sa.Column("pts", sa.Numeric(12, 2), nullable=True),
        sa.Column("scheme", sa.Text(), nullable=True),
        sa.Column("availability_status", sa.String(length=40), nullable=True),
        sa.Column("observation", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("row_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_retailer_visit_products")),
    )
    op.create_index("ix_retailer_visit_products_retailer_visit_id", "retailer_visit_products", ["retailer_visit_id"])
    op.create_index("ix_retailer_visit_products_product_id", "retailer_visit_products", ["product_id"])
    op.create_index("ix_retailer_visit_products_visit_order", "retailer_visit_products", ["retailer_visit_id", "row_order"])

    op.create_table(
        "retailer_visit_competitors",
        sa.Column("retailer_visit_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailer_visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("mapped_product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("competitor_product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("competitors.id", ondelete="SET NULL"), nullable=True),
        sa.Column("competitor_company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="SET NULL"), nullable=True),
        sa.Column("brand_name", sa.String(length=180), nullable=True),
        sa.Column("pack", sa.String(length=120), nullable=True),
        sa.Column("strength", sa.String(length=120), nullable=True),
        sa.Column("mrp", sa.Numeric(12, 2), nullable=True),
        sa.Column("ptr", sa.Numeric(12, 2), nullable=True),
        sa.Column("pts", sa.Numeric(12, 2), nullable=True),
        sa.Column("stock_qty", sa.Numeric(12, 2), nullable=True),
        sa.Column("monthly_sale_qty", sa.Numeric(12, 2), nullable=True),
        sa.Column("estimated_prescription_count", sa.Integer(), nullable=True),
        sa.Column("scheme", sa.Text(), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("row_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_retailer_visit_competitors")),
        sa.CheckConstraint("competitor_product_id IS NOT NULL OR brand_name IS NOT NULL", name="ck_retailer_visit_competitors_identity_required"),
    )
    op.create_index("ix_retailer_visit_competitors_retailer_visit_id", "retailer_visit_competitors", ["retailer_visit_id"])
    op.create_index("ix_retailer_visit_competitors_mapped_product_id", "retailer_visit_competitors", ["mapped_product_id"])
    op.create_index("ix_retailer_visit_competitors_competitor_product_id", "retailer_visit_competitors", ["competitor_product_id"])
    op.create_index("ix_retailer_visit_competitors_competitor_company_id", "retailer_visit_competitors", ["competitor_company_id"])
    op.create_index("ix_retailer_visit_competitors_visit_order", "retailer_visit_competitors", ["retailer_visit_id", "row_order"])

    op.create_table(
        "retailer_visit_doctor_references",
        sa.Column("retailer_visit_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailer_visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("practice_location_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("relationship_type", sa.String(length=60), nullable=True),
        sa.Column("retailer_feedback", sa.Text(), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("row_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_retailer_visit_doctor_references")),
    )
    op.create_index("ix_retailer_visit_doctor_references_retailer_visit_id", "retailer_visit_doctor_references", ["retailer_visit_id"])
    op.create_index("ix_retailer_visit_doctor_references_doctor_id", "retailer_visit_doctor_references", ["doctor_id"])
    op.create_index("ix_retailer_visit_doctor_references_practice_location_id", "retailer_visit_doctor_references", ["practice_location_id"])
    op.create_index("ix_retailer_visit_doctor_refs_visit_order", "retailer_visit_doctor_references", ["retailer_visit_id", "row_order"])

    op.create_table(
        "retailer_visit_prescriptions",
        sa.Column("retailer_visit_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailer_visits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("practice_location_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("competitor_product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("competitors.id", ondelete="SET NULL"), nullable=True),
        sa.Column("estimated_prescription_count", sa.Integer(), nullable=False),
        sa.Column("period_type", sa.String(length=20), nullable=False),
        sa.Column("confidence_level", sa.String(length=20), nullable=True),
        sa.Column("source", sa.String(length=60), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("row_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_retailer_visit_prescriptions")),
        sa.CheckConstraint("estimated_prescription_count >= 0", name="ck_retailer_visit_prescriptions_count_non_negative"),
        sa.CheckConstraint("period_type IN ('daily','weekly','monthly','visit_estimate')", name="ck_retailer_visit_prescriptions_period_type"),
        sa.CheckConstraint("confidence_level IS NULL OR confidence_level IN ('exact','high','medium','low')", name="ck_retailer_visit_prescriptions_confidence_level"),
        sa.CheckConstraint("product_id IS NOT NULL OR competitor_product_id IS NOT NULL", name="ck_retailer_visit_prescriptions_identity_required"),
    )
    op.create_index("ix_retailer_visit_prescriptions_retailer_visit_id", "retailer_visit_prescriptions", ["retailer_visit_id"])
    op.create_index("ix_retailer_visit_prescriptions_doctor_id", "retailer_visit_prescriptions", ["doctor_id"])
    op.create_index("ix_retailer_visit_prescriptions_practice_location_id", "retailer_visit_prescriptions", ["practice_location_id"])
    op.create_index("ix_retailer_visit_prescriptions_product_id", "retailer_visit_prescriptions", ["product_id"])
    op.create_index("ix_retailer_visit_prescriptions_competitor_product_id", "retailer_visit_prescriptions", ["competitor_product_id"])
    op.create_index("ix_retailer_visit_prescriptions_visit_order", "retailer_visit_prescriptions", ["retailer_visit_id", "row_order"])


def downgrade() -> None:
    op.drop_index("ix_retailer_visit_prescriptions_visit_order", table_name="retailer_visit_prescriptions")
    op.drop_index("ix_retailer_visit_prescriptions_competitor_product_id", table_name="retailer_visit_prescriptions")
    op.drop_index("ix_retailer_visit_prescriptions_product_id", table_name="retailer_visit_prescriptions")
    op.drop_index("ix_retailer_visit_prescriptions_practice_location_id", table_name="retailer_visit_prescriptions")
    op.drop_index("ix_retailer_visit_prescriptions_doctor_id", table_name="retailer_visit_prescriptions")
    op.drop_index("ix_retailer_visit_prescriptions_retailer_visit_id", table_name="retailer_visit_prescriptions")
    op.drop_table("retailer_visit_prescriptions")

    op.drop_index("ix_retailer_visit_doctor_refs_visit_order", table_name="retailer_visit_doctor_references")
    op.drop_index("ix_retailer_visit_doctor_references_practice_location_id", table_name="retailer_visit_doctor_references")
    op.drop_index("ix_retailer_visit_doctor_references_doctor_id", table_name="retailer_visit_doctor_references")
    op.drop_index("ix_retailer_visit_doctor_references_retailer_visit_id", table_name="retailer_visit_doctor_references")
    op.drop_table("retailer_visit_doctor_references")

    op.drop_index("ix_retailer_visit_competitors_visit_order", table_name="retailer_visit_competitors")
    op.drop_index("ix_retailer_visit_competitors_competitor_company_id", table_name="retailer_visit_competitors")
    op.drop_index("ix_retailer_visit_competitors_competitor_product_id", table_name="retailer_visit_competitors")
    op.drop_index("ix_retailer_visit_competitors_mapped_product_id", table_name="retailer_visit_competitors")
    op.drop_index("ix_retailer_visit_competitors_retailer_visit_id", table_name="retailer_visit_competitors")
    op.drop_table("retailer_visit_competitors")

    op.drop_index("ix_retailer_visit_products_visit_order", table_name="retailer_visit_products")
    op.drop_index("ix_retailer_visit_products_product_id", table_name="retailer_visit_products")
    op.drop_index("ix_retailer_visit_products_retailer_visit_id", table_name="retailer_visit_products")
    op.drop_table("retailer_visit_products")

    op.drop_index("ix_retailer_visits_company_beat_date", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_company_territory_status", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_company_retailer_date", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_company_mr_status", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_company_status_date", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_status", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_visit_date", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_mr_user_id", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_beat_id", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_territory_id", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_retailer_id", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_visit_reference", table_name="retailer_visits")
    op.drop_index("ix_retailer_visits_company_id", table_name="retailer_visits")
    op.drop_table("retailer_visits")
