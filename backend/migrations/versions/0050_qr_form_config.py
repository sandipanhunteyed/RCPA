"""Add form_config to campaign_doctor_qrs and doctor_name to campaign_patient_leads

Revision ID: 0050_qr_form_config
Revises: 0049_fix_campaign_qr_unique
Create Date: 2026-12-19
"""

from alembic import op
import sqlalchemy as sa


revision = "0050_qr_form_config"
down_revision = "0049_fix_campaign_qr_unique"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("campaign_doctor_qrs", sa.Column("form_config", sa.JSON(), nullable=True))
    op.add_column("campaign_patient_leads", sa.Column("doctor_name", sa.String(length=180), nullable=True))


def downgrade() -> None:
    op.drop_column("campaign_patient_leads", "doctor_name")
    op.drop_column("campaign_doctor_qrs", "form_config")
