"""client_requirements

Revision ID: 0029_client_requirements
Revises: 0028_location_intelligence
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0029_client_requirements"
down_revision = "0028_location_intelligence"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("attendance_lock_enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("companies", sa.Column("attendance_lock_time", sa.String(length=5), nullable=False, server_default="10:30"))

    op.add_column("attendance_records", sa.Column("lock_overridden", sa.Boolean(), nullable=False, server_default=sa.false()))

    op.add_column("doctor_practice_locations", sa.Column("location_reviewed_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("doctor_practice_locations", sa.Column("location_review_notes", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_doctor_practice_locations_reviewed_by",
        "doctor_practice_locations",
        "users",
        ["location_reviewed_by"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "doctor_camps",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("camp_date", sa.Date(), nullable=False),
        sa.Column("doctor_name", sa.String(length=180), nullable=False),
        sa.Column("venue", sa.String(length=240), nullable=False),
        sa.Column("start_time", sa.String(length=16), nullable=False),
        sa.Column("end_time", sa.String(length=16), nullable=False),
        sa.Column("patients_attended", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("prescriptions_generated", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("business_generated_pts", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("pob_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_doctor_camps_company_date", "doctor_camps", ["company_id", "camp_date"])

    op.create_table(
        "doctor_calls",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("practice_location_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("call_date", sa.Date(), nullable=False),
        sa.Column("call_type", sa.String(length=30), nullable=False, server_default="in_person"),
        sa.Column("products_discussed", sa.Text(), nullable=True),
        sa.Column("samples_given", sa.Text(), nullable=True),
        sa.Column("pob_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("next_follow_up_date", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_doctor_calls_company_doctor_date", "doctor_calls", ["company_id", "doctor_id", "call_date"])

    op.create_table(
        "doctor_brfs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("brf_date", sa.Date(), nullable=False),
        sa.Column("purpose", sa.String(length=200), nullable=False),
        sa.Column("requested_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("expected_business", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("actual_business", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_doctor_brfs_company_status_date", "doctor_brfs", ["company_id", "status", "brf_date"])

    op.create_table(
        "party_monthly_bills",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("billing_month", sa.String(length=7), nullable=False),
        sa.Column("bill_number", sa.String(length=60), nullable=False),
        sa.Column("orders_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("subtotal_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("discount_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("tax_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("paid_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("balance_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="generated"),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.UniqueConstraint("company_id", "retailer_id", "billing_month", name="uq_party_monthly_bill_company_retailer_month"),
    )
    op.create_index("ix_party_monthly_bills_company_month", "party_monthly_bills", ["company_id", "billing_month"])

    op.create_table(
        "mr_targets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("target_month", sa.String(length=7), nullable=False),
        sa.Column("target_quantity", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("received_quantity", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("target_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("achieved_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("remarks", sa.Text(), nullable=True),
    )
    op.create_index("ix_mr_targets_company_month_user", "mr_targets", ["company_id", "target_month", "user_id"])

    op.create_table(
        "stock_statements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("party_name", sa.String(length=180), nullable=False),
        sa.Column("party_address", sa.String(length=300), nullable=True),
        sa.Column("party_phone", sa.String(length=60), nullable=True),
        sa.Column("party_email", sa.String(length=180), nullable=True),
        sa.Column("party_gstin", sa.String(length=60), nullable=True),
        sa.Column("division_name", sa.String(length=120), nullable=True),
        sa.Column("period_from", sa.Date(), nullable=False),
        sa.Column("period_to", sa.Date(), nullable=False),
        sa.Column("reorder_multiplier", sa.Numeric(6, 2), nullable=False, server_default="1.50"),
        sa.Column("notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_stock_statements_company_period", "stock_statements", ["company_id", "period_from", "period_to"])

    op.create_table(
        "stock_statement_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("statement_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stock_statements.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("item_description", sa.String(length=180), nullable=False),
        sa.Column("pack_size", sa.String(length=40), nullable=True),
        sa.Column("unit_rate", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("opening_stock", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("purchases", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("sale_return", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("repl_in", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("total_stock", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("sales", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("purchase_return", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("repl_out", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("closing_stock", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("reorder_qty", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("scrap_qty", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
    )


def downgrade() -> None:
    op.drop_table("stock_statement_items")
    op.drop_table("stock_statements")
    op.drop_table("mr_targets")
    op.drop_table("party_monthly_bills")
    op.drop_table("doctor_brfs")
    op.drop_table("doctor_calls")
    op.drop_table("doctor_camps")
    op.drop_constraint("fk_doctor_practice_locations_reviewed_by", "doctor_practice_locations", type_="foreignkey")
    op.drop_column("doctor_practice_locations", "location_review_notes")
    op.drop_column("doctor_practice_locations", "location_reviewed_at")
    op.drop_column("doctor_practice_locations", "location_reviewed_by")
    op.drop_column("attendance_records", "lock_overridden")
    op.drop_column("companies", "attendance_lock_time")
    op.drop_column("companies", "attendance_lock_enabled")
