"""Add user_doctor_assignments table for scoped patient lead visibility

Revision ID: 0051_user_doctor_assignments
Revises: 0050_qr_form_config
Create Date: 2026-12-19
"""

from alembic import op
import sqlalchemy as sa


revision = "0051_user_doctor_assignments"
down_revision = "0050_qr_form_config"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_doctor_assignments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", sa.Uuid(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("doctor_id", sa.Uuid(), sa.ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.UniqueConstraint("company_id", "user_id", "doctor_id", name="uq_user_doctor_assignment"),
    )


def downgrade() -> None:
    op.drop_table("user_doctor_assignments")
