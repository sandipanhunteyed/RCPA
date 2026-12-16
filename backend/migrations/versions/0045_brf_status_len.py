"""Widen doctor_brfs.status to support returned_for_correction

Revision ID: 0045_brf_status_len
Revises: 0044_visit_types_default
Create Date: 2026-12-16
"""

from alembic import op
import sqlalchemy as sa


revision = "0045_brf_status_len"
down_revision = "0044_visit_types_default"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "doctor_brfs",
        "status",
        existing_type=sa.String(length=20),
        type_=sa.String(length=40),
        existing_nullable=False,
    )


def downgrade() -> None:
    op.alter_column(
        "doctor_brfs",
        "status",
        existing_type=sa.String(length=40),
        type_=sa.String(length=20),
        existing_nullable=False,
    )
