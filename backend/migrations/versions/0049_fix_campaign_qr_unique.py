"""Allow multiple doctor QRs per campaign by replacing uq_campaign_qr with lookup index

Revision ID: 0049_fix_campaign_qr_unique
Revises: 0048_nullable_doctor_mr
Create Date: 2026-12-18
"""

from alembic import op


revision = "0049_fix_campaign_qr_unique"
down_revision = "0048_nullable_doctor_mr"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE campaign_doctor_qrs DROP CONSTRAINT IF EXISTS uq_campaign_qr")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_campaign_doctor_qr_lookup "
        "ON campaign_doctor_qrs (company_id, campaign_id, doctor_id, mr_user_id)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_campaign_doctor_qr_lookup")
