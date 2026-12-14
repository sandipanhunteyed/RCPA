"""campaigns

Revision ID: 0032_campaigns
Revises: 0031_device_imei_lock
Create Date: 2026-12-14
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0032_campaigns"
down_revision = "0031_device_imei_lock"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "campaigns",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("owner_type", sa.String(length=20), nullable=False, server_default="TENANT"),
        sa.Column("owner_tenant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("placement", sa.String(length=40), nullable=False, server_default="WEB_POPUP"),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("image_url_carousel", sa.Text(), nullable=True),
        sa.Column("image_url_mobile_popup", sa.Text(), nullable=True),
        sa.Column("image_url_web_popup", sa.Text(), nullable=True),
        sa.Column("focal_x", sa.Float(), nullable=False, server_default="0.5"),
        sa.Column("focal_y", sa.Float(), nullable=False, server_default="0.5"),
        sa.Column("action_type", sa.String(length=30), nullable=False, server_default="NONE"),
        sa.Column("action_destination", sa.Text(), nullable=True),
        sa.Column("audience_type", sa.String(length=30), nullable=False, server_default="ALL_MY_TENANT_USERS"),
        sa.Column("audience_details", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="Asia/Kolkata"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("frequency_cap", sa.String(length=30), nullable=False, server_default="ONCE_PER_DAY"),
        sa.Column("impressions_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("clicks_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("dismissals_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_campaigns_delivery", "campaigns", ["status", "placement", "start_at", "end_at"])
    op.create_index("ix_campaigns_owner", "campaigns", ["owner_type", "owner_tenant_id", "status"])

    op.create_table(
        "campaign_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("campaign_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("session_id", sa.String(length=120), nullable=True),
        sa.Column("event_type", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_campaign_events_campaign_type", "campaign_events", ["campaign_id", "event_type", "created_at"])


def downgrade() -> None:
    op.drop_table("campaign_events")
    op.drop_table("campaigns")
