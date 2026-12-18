"""Make doctor_id and mr_user_id nullable in campaign_doctor_qrs and campaign_patient_leads

Revision ID: 0048_make_doctor_mr_nullable_in_campaign_qr
Revises: 0047_campaign_qr_leads
Create Date: 2026-12-18
"""

from alembic import op
import sqlalchemy as sa


revision = "0048_nullable_doctor_mr"
down_revision = "0047_campaign_qr_leads"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Make doctor_id and mr_user_id nullable in campaign_doctor_qrs
    op.alter_column("campaign_doctor_qrs", "doctor_id", existing_type=sa.Uuid(), nullable=True)
    op.alter_column("campaign_doctor_qrs", "mr_user_id", existing_type=sa.Uuid(), nullable=True)

    # Drop old unique constraint and create new one
    op.drop_constraint("uq_campaign_doctor_mr_qr", "campaign_doctor_qrs", type_="unique")

    # Delete duplicate campaign_doctor_qrs rows, keeping the latest per (company_id, campaign_id)
    op.execute("""
    DELETE FROM campaign_doctor_qrs
    WHERE ctid NOT IN (
        SELECT max(ctid)
        FROM campaign_doctor_qrs
        GROUP BY company_id, campaign_id
    )
    """)

    op.create_unique_constraint("uq_campaign_qr", "campaign_doctor_qrs", ["company_id", "campaign_id"])

    # Make doctor_id, mr_user_id, qr_id nullable in campaign_patient_leads
    op.alter_column("campaign_patient_leads", "doctor_id", existing_type=sa.Uuid(), nullable=True)
    op.alter_column("campaign_patient_leads", "mr_user_id", existing_type=sa.Uuid(), nullable=True)
    op.alter_column("campaign_patient_leads", "qr_id", existing_type=sa.Uuid(), nullable=True)

    # Add qr_token and scan_count to campaigns
    op.add_column("campaigns", sa.Column("qr_token", sa.String(length=40), nullable=True, unique=True))
    op.add_column("campaigns", sa.Column("scan_count", sa.Integer(), nullable=False, server_default="0"))
    op.create_index("ix_campaigns_qr_token", "campaigns", ["qr_token"], unique=True)


def downgrade() -> None:
    # Drop new unique constraint and restore old one
    op.drop_constraint("uq_campaign_qr", "campaign_doctor_qrs", type_="unique")
    op.create_unique_constraint("uq_campaign_doctor_mr_qr", "campaign_doctor_qrs", ["company_id", "campaign_id", "doctor_id", "mr_user_id"])

    # Make doctor_id and mr_user_id NOT NULL in campaign_doctor_qrs
    op.alter_column("campaign_doctor_qrs", "doctor_id", existing_type=sa.Uuid(), nullable=False)
    op.alter_column("campaign_doctor_qrs", "mr_user_id", existing_type=sa.Uuid(), nullable=False)

    # Make doctor_id, mr_user_id, qr_id NOT NULL in campaign_patient_leads
    op.alter_column("campaign_patient_leads", "doctor_id", existing_type=sa.Uuid(), nullable=False)
    op.alter_column("campaign_patient_leads", "mr_user_id", existing_type=sa.Uuid(), nullable=False)
    op.alter_column("campaign_patient_leads", "qr_id", existing_type=sa.Uuid(), nullable=False)

    # Drop qr_token and scan_count from campaigns
    op.drop_index("ix_campaigns_qr_token", table_name="campaigns")
    op.drop_column("campaigns", "qr_token")
    op.drop_column("campaigns", "scan_count")