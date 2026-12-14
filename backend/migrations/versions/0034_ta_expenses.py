"""ta_expenses

Revision ID: 0034_ta_expenses
Revises: 0033_attendance_imei
Create Date: 2026-12-14
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0034_ta_expenses"
down_revision = "0033_attendance_imei"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ta_expenses",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("claim_date", sa.Date(), nullable=False),
        sa.Column("travel_mode", sa.String(length=40), nullable=False, server_default="bike"),
        sa.Column("from_place", sa.String(length=160), nullable=True),
        sa.Column("to_place", sa.String(length=160), nullable=True),
        sa.Column("distance_km", sa.Numeric(8, 2), nullable=False, server_default="0"),
        sa.Column("ta_amount", sa.Numeric(10, 2), nullable=False, server_default="0"),
        sa.Column("da_amount", sa.Numeric(10, 2), nullable=False, server_default="0"),
        sa.Column("other_amount", sa.Numeric(10, 2), nullable=False, server_default="0"),
        sa.Column("total_amount", sa.Numeric(10, 2), nullable=False, server_default="0"),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ta_expenses_company_id", "ta_expenses", ["company_id"])
    op.create_index("ix_ta_expenses_user_id", "ta_expenses", ["user_id"])
    op.create_index("ix_ta_expenses_claim_date", "ta_expenses", ["claim_date"])
    op.create_index("ix_ta_expenses_status", "ta_expenses", ["status"])


def downgrade() -> None:
    op.drop_index("ix_ta_expenses_status", table_name="ta_expenses")
    op.drop_index("ix_ta_expenses_claim_date", table_name="ta_expenses")
    op.drop_index("ix_ta_expenses_user_id", table_name="ta_expenses")
    op.drop_index("ix_ta_expenses_company_id", table_name="ta_expenses")
    op.drop_table("ta_expenses")
