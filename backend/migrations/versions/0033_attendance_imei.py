"""attendance_imei

Revision ID: 0033_attendance_imei
Revises: 0032_campaigns
Create Date: 2026-12-14
"""

from alembic import op
import sqlalchemy as sa

revision = "0033_attendance_imei"
down_revision = "0032_campaigns"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("attendance_records", sa.Column("punch_in_device_imei", sa.String(length=80), nullable=True))
    op.add_column("attendance_records", sa.Column("punch_out_device_imei", sa.String(length=80), nullable=True))


def downgrade() -> None:
    op.drop_column("attendance_records", "punch_out_device_imei")
    op.drop_column("attendance_records", "punch_in_device_imei")
