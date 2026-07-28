"""attendance

Revision ID: 0023_attendance
Revises: 0022_visit_configuration
Create Date: 2026-07-28
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0023_attendance"
down_revision = "0022_visit_configuration"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "attendance_records",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("attendance_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="present"),
        sa.Column("punch_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("punch_in_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("punch_in_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("punch_in_accuracy_meters", sa.Numeric(10, 2), nullable=True),
        sa.Column("punch_in_location_source", sa.String(length=20), nullable=True),
        sa.Column("punch_in_permission_state", sa.String(length=20), nullable=True),
        sa.Column("punch_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("punch_out_latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("punch_out_longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("punch_out_accuracy_meters", sa.Numeric(10, 2), nullable=True),
        sa.Column("punch_out_location_source", sa.String(length=20), nullable=True),
        sa.Column("punch_out_permission_state", sa.String(length=20), nullable=True),
        sa.Column("total_hours", sa.Numeric(5, 2), nullable=True),
        sa.Column("is_late", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("marked_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_attendance_records")),
        sa.UniqueConstraint("company_id", "user_id", "attendance_date", name="uq_attendance_company_user_date"),
    )
    op.create_index("ix_attendance_records_company_id", "attendance_records", ["company_id"])
    op.create_index("ix_attendance_records_user_id", "attendance_records", ["user_id"])
    op.create_index("ix_attendance_records_attendance_date", "attendance_records", ["attendance_date"])
    op.create_index("ix_attendance_records_status", "attendance_records", ["status"])
    op.create_index("ix_attendance_records_marked_by_user_id", "attendance_records", ["marked_by_user_id"])
    op.create_index("ix_attendance_company_user_date", "attendance_records", ["company_id", "user_id", "attendance_date"])
    op.create_index("ix_attendance_company_date_status", "attendance_records", ["company_id", "attendance_date", "status"])


def downgrade() -> None:
    op.drop_index("ix_attendance_company_date_status", table_name="attendance_records")
    op.drop_index("ix_attendance_company_user_date", table_name="attendance_records")
    op.drop_index("ix_attendance_records_marked_by_user_id", table_name="attendance_records")
    op.drop_index("ix_attendance_records_status", table_name="attendance_records")
    op.drop_index("ix_attendance_records_attendance_date", table_name="attendance_records")
    op.drop_index("ix_attendance_records_user_id", table_name="attendance_records")
    op.drop_index("ix_attendance_records_company_id", table_name="attendance_records")
    op.drop_table("attendance_records")
