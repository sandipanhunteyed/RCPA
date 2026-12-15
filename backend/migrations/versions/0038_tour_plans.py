"""tour_plans

Revision ID: 0038_tour_plans
Revises: 0037_tenant_onboarding
Create Date: 2026-12-15
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0038_tour_plans"
down_revision = "0037_tenant_onboarding"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "monthly_tour_plans",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("plan_month", sa.String(7), nullable=False),
        sa.Column("title", sa.String(160), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="draft"),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("company_id", "user_id", "plan_month", name="uq_mtp_company_user_month"),
    )
    op.create_index("ix_monthly_tour_plans_company_month", "monthly_tour_plans", ["company_id", "plan_month"])
    op.create_index("ix_monthly_tour_plans_user_id", "monthly_tour_plans", ["user_id"])

    op.create_table(
        "tour_plan_days",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("tour_plan_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("monthly_tour_plans.id", ondelete="CASCADE"), nullable=False),
        sa.Column("plan_date", sa.Date(), nullable=False),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="SET NULL"), nullable=True),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("planned_calls", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("planned_visits", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("work_type", sa.String(40), nullable=False, server_default="field"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("execution_status", sa.String(20), nullable=False, server_default="planned"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_tour_plan_days_tour_plan_id", "tour_plan_days", ["tour_plan_id"])
    op.create_index("ix_tour_plan_days_company_date", "tour_plan_days", ["company_id", "plan_date"])


def downgrade() -> None:
    op.drop_index("ix_tour_plan_days_company_date", table_name="tour_plan_days")
    op.drop_index("ix_tour_plan_days_tour_plan_id", table_name="tour_plan_days")
    op.drop_table("tour_plan_days")
    op.drop_index("ix_monthly_tour_plans_user_id", table_name="monthly_tour_plans")
    op.drop_index("ix_monthly_tour_plans_company_month", table_name="monthly_tour_plans")
    op.drop_table("monthly_tour_plans")
