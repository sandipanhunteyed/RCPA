"""leave_management

Revision ID: 0025_leave_management
Revises: 0024_orders
Create Date: 2026-08-01
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0025_leave_management"
down_revision = "0024_orders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "leave_types",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=True),
        sa.Column("annual_quota_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_paid", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_leave_types")),
        sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_leave_types_company_name_deleted"),
    )
    op.create_index("ix_leave_types_company_id", "leave_types", ["company_id"])
    op.create_index("ix_leave_types_name", "leave_types", ["name"])
    op.create_index("ix_leave_types_code", "leave_types", ["code"])

    op.create_table(
        "holidays",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("holiday_date", sa.Date(), nullable=False),
        sa.Column("is_optional", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_holidays")),
        sa.UniqueConstraint("company_id", "holiday_date", "name", "is_deleted", name="uq_holidays_company_date_name_deleted"),
    )
    op.create_index("ix_holidays_company_id", "holidays", ["company_id"])
    op.create_index("ix_holidays_holiday_date", "holidays", ["holiday_date"])
    op.create_index("ix_holidays_company_date", "holidays", ["company_id", "holiday_date"])

    op.create_table(
        "leave_requests",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("leave_type_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("leave_types.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("total_days", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("reviewer_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("review_remarks", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_leave_requests")),
    )
    op.create_index("ix_leave_requests_company_id", "leave_requests", ["company_id"])
    op.create_index("ix_leave_requests_user_id", "leave_requests", ["user_id"])
    op.create_index("ix_leave_requests_leave_type_id", "leave_requests", ["leave_type_id"])
    op.create_index("ix_leave_requests_start_date", "leave_requests", ["start_date"])
    op.create_index("ix_leave_requests_status", "leave_requests", ["status"])
    op.create_index("ix_leave_requests_reviewer_user_id", "leave_requests", ["reviewer_user_id"])
    op.create_index("ix_leave_requests_company_user_status", "leave_requests", ["company_id", "user_id", "status"])
    op.create_index("ix_leave_requests_company_status_start", "leave_requests", ["company_id", "status", "start_date"])

    op.add_column("attendance_records", sa.Column("leave_request_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("leave_requests.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_attendance_records_leave_request_id", "attendance_records", ["leave_request_id"])


def downgrade() -> None:
    op.drop_index("ix_attendance_records_leave_request_id", table_name="attendance_records")
    op.drop_column("attendance_records", "leave_request_id")

    op.drop_index("ix_leave_requests_company_status_start", table_name="leave_requests")
    op.drop_index("ix_leave_requests_company_user_status", table_name="leave_requests")
    op.drop_index("ix_leave_requests_reviewer_user_id", table_name="leave_requests")
    op.drop_index("ix_leave_requests_status", table_name="leave_requests")
    op.drop_index("ix_leave_requests_start_date", table_name="leave_requests")
    op.drop_index("ix_leave_requests_leave_type_id", table_name="leave_requests")
    op.drop_index("ix_leave_requests_user_id", table_name="leave_requests")
    op.drop_index("ix_leave_requests_company_id", table_name="leave_requests")
    op.drop_table("leave_requests")

    op.drop_index("ix_holidays_company_date", table_name="holidays")
    op.drop_index("ix_holidays_holiday_date", table_name="holidays")
    op.drop_index("ix_holidays_company_id", table_name="holidays")
    op.drop_table("holidays")

    op.drop_index("ix_leave_types_code", table_name="leave_types")
    op.drop_index("ix_leave_types_name", table_name="leave_types")
    op.drop_index("ix_leave_types_company_id", table_name="leave_types")
    op.drop_table("leave_types")
