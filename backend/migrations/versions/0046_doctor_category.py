"""Add doctor_category (core / non_core) to doctors

Revision ID: 0046_doctor_category
Revises: 0045_brf_status_len
Create Date: 2026-12-17
"""

from alembic import op
import sqlalchemy as sa


revision = "0046_doctor_category"
down_revision = "0045_brf_status_len"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "doctors",
        sa.Column("doctor_category", sa.String(length=20), nullable=False, server_default="core"),
    )
    op.create_index("ix_doctors_doctor_category", "doctors", ["doctor_category"])


def downgrade() -> None:
    op.drop_index("ix_doctors_doctor_category", table_name="doctors")
    op.drop_column("doctors", "doctor_category")
