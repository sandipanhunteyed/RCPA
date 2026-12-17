"""Add campaign product_id, campaign_doctor_qrs & campaign_patient_leads

Revision ID: 0047_campaign_qr_leads
Revises: 0046_doctor_category
Create Date: 2026-12-17
"""

from alembic import op
import sqlalchemy as sa


revision = "0047_campaign_qr_leads"
down_revision = "0046_doctor_category"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("campaigns", sa.Column("product_id", sa.Uuid(), nullable=True))
    op.create_foreign_key("fk_campaigns_product_id", "campaigns", "products", ["product_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_campaigns_product_id", "campaigns", ["product_id"])

    op.create_table(
        "campaign_doctor_qrs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("company_id", sa.Uuid(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("campaign_id", sa.Uuid(), sa.ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("doctor_id", sa.Uuid(), sa.ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("mr_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("qr_token", sa.String(length=40), nullable=False, unique=True, index=True),
        sa.Column("scan_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.UniqueConstraint("company_id", "campaign_id", "doctor_id", "mr_user_id", name="uq_campaign_doctor_mr_qr"),
    )

    op.create_table(
        "campaign_patient_leads",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("company_id", sa.Uuid(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("qr_id", sa.Uuid(), sa.ForeignKey("campaign_doctor_qrs.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("campaign_id", sa.Uuid(), sa.ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("doctor_id", sa.Uuid(), sa.ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("mr_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("patient_name", sa.String(length=180), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False, index=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False, index=True),
    )


def downgrade() -> None:
    op.drop_table("campaign_patient_leads")
    op.drop_table("campaign_doctor_qrs")
    op.drop_index("ix_campaigns_product_id", table_name="campaigns")
    op.drop_constraint("fk_campaigns_product_id", "campaigns", type_="foreignkey")
    op.drop_column("campaigns", "product_id")
