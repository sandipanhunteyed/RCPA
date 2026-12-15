"""saas_subscriptions

Revision ID: 0039_saas_subscriptions
Revises: 0038_tour_plans
Create Date: 2026-12-15
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0039_saas_subscriptions"
down_revision = "0038_tour_plans"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("subscription_plan", sa.String(40), nullable=False, server_default="standard"))
    op.add_column("companies", sa.Column("subscription_status", sa.String(20), nullable=False, server_default="active"))
    op.add_column("companies", sa.Column("user_limit", sa.Integer(), nullable=False, server_default="50"))
    op.add_column(
        "companies",
        sa.Column("feature_flags", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )


def downgrade() -> None:
    op.drop_column("companies", "feature_flags")
    op.drop_column("companies", "user_limit")
    op.drop_column("companies", "subscription_status")
    op.drop_column("companies", "subscription_plan")
