"""office_timings

Revision ID: 0035_office_timings
Revises: 0034_ta_expenses
Create Date: 2026-12-14
"""

from alembic import op
import sqlalchemy as sa

revision = "0035_office_timings"
down_revision = "0034_ta_expenses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("office_start_time", sa.String(length=5), nullable=False, server_default="10:30"))
    op.add_column("companies", sa.Column("office_end_time", sa.String(length=5), nullable=False, server_default="19:00"))
    op.add_column("companies", sa.Column("saturday_end_time", sa.String(length=5), nullable=False, server_default="17:00"))
    op.add_column("companies", sa.Column("grace_late_minutes", sa.Integer(), nullable=False, server_default="10"))
    op.add_column("companies", sa.Column("grace_early_minutes", sa.Integer(), nullable=False, server_default="10"))
    op.add_column("companies", sa.Column("weekly_off_day", sa.String(length=12), nullable=False, server_default="sun"))


def downgrade() -> None:
    op.drop_column("companies", "weekly_off_day")
    op.drop_column("companies", "grace_early_minutes")
    op.drop_column("companies", "grace_late_minutes")
    op.drop_column("companies", "saturday_end_time")
    op.drop_column("companies", "office_end_time")
    op.drop_column("companies", "office_start_time")
