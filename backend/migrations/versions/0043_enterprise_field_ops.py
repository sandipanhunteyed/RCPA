"""enterprise_field_ops

Revision ID: 0043_enterprise_field_ops
Revises: 0042_saas_entitlements
Create Date: 2026-12-16
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0043_enterprise_field_ops"
down_revision = "0042_saas_entitlements"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Zone, Region, Beat & Employee Hierarchy
    op.add_column("designations", sa.Column("hierarchy_level", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("zone_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("zones.id", ondelete="SET NULL"), nullable=True))
    op.add_column("users", sa.Column("region_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("regions.id", ondelete="SET NULL"), nullable=True))
    op.add_column("users", sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True))
    op.add_column("users", sa.Column("assignment_effective_from", sa.Date(), nullable=True))
    op.create_index("ix_users_zone_id", "users", ["zone_id"])
    op.create_index("ix_users_region_id", "users", ["region_id"])
    op.create_index("ix_users_beat_id", "users", ["beat_id"])

    op.add_column(
        "employee_territory_assignments",
        sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True),
    )

    # 2. Versioned Visit Templates & Separate Visits (Doctor / Retailer / Stockist)
    op.add_column("visit_templates", sa.Column("visit_type", sa.String(24), nullable=False, server_default="retailer"))
    op.add_column("visit_templates", sa.Column("version_number", sa.Integer(), nullable=False, server_default="1"))
    op.create_index("ix_visit_templates_company_type", "visit_templates", ["company_id", "visit_type"])

    op.create_table(
        "visit_template_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("template_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("visit_templates.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("visit_type", sa.String(24), nullable=False, server_default="retailer"),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("snapshot_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("template_id", "version_number", name="uq_visit_template_version"),
    )

    op.add_column("retailer_visits", sa.Column("client_uuid", sa.String(80), nullable=True))
    op.add_column("retailer_visits", sa.Column("template_version_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("retailer_visits", sa.Column("template_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column("retailer_visits", sa.Column("hierarchy_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.create_index("ix_retailer_visits_client_uuid", "retailer_visits", ["company_id", "client_uuid"])

    op.create_table(
        "doctor_visits",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("visit_reference", sa.String(60), nullable=False, index=True),
        sa.Column("client_uuid", sa.String(80), nullable=True),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("practice_location_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True),
        sa.Column("mr_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("visit_date", sa.Date(), nullable=False, index=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="draft", index=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_in_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_in_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_out_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_out_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("products_detailed", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("samples_given", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("gifts_given", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("pob_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("next_follow_up_date", sa.Date(), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("attachments", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("template_version_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("template_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("hierarchy_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_doctor_visits_company_date", "doctor_visits", ["company_id", "visit_date"])
    op.create_index("ix_doctor_visits_client_uuid", "doctor_visits", ["company_id", "client_uuid"])

    op.create_table(
        "stockist_visits",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("visit_reference", sa.String(60), nullable=False, index=True),
        sa.Column("client_uuid", sa.String(80), nullable=True),
        sa.Column("stockist_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True),
        sa.Column("mr_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("visit_date", sa.Date(), nullable=False, index=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="draft", index=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_in_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_in_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_out_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("check_out_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("primary_order_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("payment_collected", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("outstanding_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("stock_checked", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("custom_values", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("attachments", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("template_version_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("template_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("hierarchy_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_stockist_visits_company_date", "stockist_visits", ["company_id", "visit_date"])
    op.create_index("ix_stockist_visits_client_uuid", "stockist_visits", ["company_id", "client_uuid"])

    # 3. Tour Plan Deviation
    op.add_column("tour_plan_days", sa.Column("activity_type", sa.String(30), nullable=False, server_default="field"))
    op.add_column("tour_plan_days", sa.Column("deviation_status", sa.String(30), nullable=False, server_default="planned"))
    op.add_column("tour_plan_days", sa.Column("deviation_reason", sa.Text(), nullable=True))
    op.add_column("tour_plan_days", sa.Column("rescheduled_to_date", sa.Date(), nullable=True))
    op.add_column("tour_plan_days", sa.Column("deviation_approval_status", sa.String(20), nullable=False, server_default="none"))
    op.add_column("tour_plan_days", sa.Column("deviation_reviewed_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("tour_plan_days", sa.Column("deviation_reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("tour_plan_days", sa.Column("deviation_review_notes", sa.Text(), nullable=True))

    # 4. OPD Camps & Meetings
    op.add_column("doctor_camps", sa.Column("client_uuid", sa.String(80), nullable=True))
    op.add_column("doctor_camps", sa.Column("prescription_items", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")))
    op.add_column("doctor_camps", sa.Column("check_in_latitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("doctor_camps", sa.Column("check_in_longitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("doctor_camps", sa.Column("hierarchy_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True))

    op.create_table(
        "field_meetings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("client_uuid", sa.String(80), nullable=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("meeting_type", sa.String(40), nullable=False, server_default="CME"),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("meeting_date", sa.Date(), nullable=False, index=True),
        sa.Column("start_time", sa.String(16), nullable=True),
        sa.Column("end_time", sa.String(16), nullable=True),
        sa.Column("venue", sa.String(240), nullable=True),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="SET NULL"), nullable=True),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("attendees_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("attendee_names", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("agenda", sa.Text(), nullable=True),
        sa.Column("outcome", sa.Text(), nullable=True),
        sa.Column("expenses_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="completed"),
        sa.Column("hierarchy_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )
    op.create_index("ix_field_meetings_company_date", "field_meetings", ["company_id", "meeting_date"])

    # 5. Stockist Stock Ledger
    op.add_column("stock_statement_items", sa.Column("batch_number", sa.String(60), nullable=True))
    op.add_column("stock_statement_items", sa.Column("expiry_qty", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("stock_statement_items", sa.Column("damaged_qty", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("stock_statement_items", sa.Column("transfer_in_qty", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("stock_statement_items", sa.Column("transfer_out_qty", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("stock_statement_items", sa.Column("adjustment_qty", sa.Numeric(14, 2), nullable=False, server_default="0.00"))

    op.create_table(
        "stock_ledger_transactions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("statement_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stock_statements.id", ondelete="CASCADE"), nullable=True, index=True),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("product_name", sa.String(180), nullable=False),
        sa.Column("batch_number", sa.String(60), nullable=True),
        sa.Column("transaction_type", sa.String(30), nullable=False, index=True),
        sa.Column("quantity", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("unit_rate", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("source", sa.String(20), nullable=False, server_default="manual"),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("transaction_date", sa.Date(), nullable=False, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )

    # 6. BRF Format & Tracking
    op.add_column("doctor_brfs", sa.Column("be_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("doctor_brfs", sa.Column("jr_abm_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("doctor_brfs", sa.Column("sr_abm_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("doctor_brfs", sa.Column("speciality", sa.String(120), nullable=True))
    op.add_column("doctor_brfs", sa.Column("doctor_phone", sa.String(40), nullable=True))
    op.add_column("doctor_brfs", sa.Column("brf_month", sa.String(7), nullable=True, index=True))
    op.add_column("doctor_brfs", sa.Column("period_label", sa.String(60), nullable=True))
    op.add_column("doctor_brfs", sa.Column("business_potential", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("doctor_brfs", sa.Column("last_month_support", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("doctor_brfs", sa.Column("current_support", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("doctor_brfs", sa.Column("increment_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"))
    op.add_column("doctor_brfs", sa.Column("achievement_pct", sa.Numeric(8, 2), nullable=False, server_default="0.00"))
    op.add_column("doctor_brfs", sa.Column("approval_comments", sa.Text(), nullable=True))
    op.add_column("doctor_brfs", sa.Column("resubmission_count", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("doctor_brfs", sa.Column("hierarchy_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True))

    op.create_table(
        "doctor_brf_chemists",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("brf_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_brfs.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("chemist_index", sa.Integer(), nullable=False),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("chemist_name", sa.String(180), nullable=False),
        sa.Column("place_area", sa.String(180), nullable=True),
        sa.Column("contact_person", sa.String(120), nullable=True),
        sa.Column("mobile_no", sa.String(40), nullable=True),
        sa.Column("stockist_name", sa.String(180), nullable=True),
        sa.Column("patients_served_per_month", sa.String(120), nullable=True),
    )

    op.create_table(
        "doctor_brf_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("brf_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_brfs.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_name", sa.String(180), nullable=False),
        sa.Column("pts_snapshot", sa.Numeric(14, 4), nullable=False, server_default="0.0000"),
        sa.Column("chemist_quantities", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("total_qty", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_pts_value", sa.Numeric(14, 4), nullable=False, server_default="0.0000"),
    )

    op.create_table(
        "doctor_brf_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("brf_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_brfs.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("action", sa.String(40), nullable=False),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("comments", sa.Text(), nullable=True),
        sa.Column("snapshot_total_pts", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
    )


def downgrade() -> None:
    op.drop_table("doctor_brf_history")
    op.drop_table("doctor_brf_items")
    op.drop_table("doctor_brf_chemists")
    for col in [
        "hierarchy_snapshot", "resubmission_count", "approval_comments", "achievement_pct",
        "increment_amount", "current_support", "last_month_support", "business_potential",
        "period_label", "brf_month", "doctor_phone", "speciality",
        "sr_abm_user_id", "jr_abm_user_id", "be_user_id",
    ]:
        op.drop_column("doctor_brfs", col)
    op.drop_table("stock_ledger_transactions")
    for col in ["adjustment_qty", "transfer_out_qty", "transfer_in_qty", "damaged_qty", "expiry_qty", "batch_number"]:
        op.drop_column("stock_statement_items", col)
    op.drop_table("field_meetings")
    for col in ["hierarchy_snapshot", "check_in_longitude", "check_in_latitude", "prescription_items", "client_uuid"]:
        op.drop_column("doctor_camps", col)
    for col in [
        "deviation_review_notes", "deviation_reviewed_at", "deviation_reviewed_by",
        "deviation_approval_status", "rescheduled_to_date", "deviation_reason",
        "deviation_status", "activity_type",
    ]:
        op.drop_column("tour_plan_days", col)
    op.drop_table("stockist_visits")
    op.drop_table("doctor_visits")
    for col in ["hierarchy_snapshot", "template_snapshot", "template_version_id", "client_uuid"]:
        op.drop_column("retailer_visits", col)
    op.drop_table("visit_template_versions")
    op.drop_column("visit_templates", "version_number")
    op.drop_column("visit_templates", "visit_type")
    op.drop_column("employee_territory_assignments", "beat_id")
    for col in ["assignment_effective_from", "beat_id", "region_id", "zone_id"]:
        op.drop_column("users", col)
    op.drop_column("designations", "hierarchy_level")
