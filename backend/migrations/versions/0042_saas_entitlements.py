"""saas_entitlements

Revision ID: 0042_saas_entitlements
Revises: 0041_admin_full_permissions
Create Date: 2026-12-15
"""

import json
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0042_saas_entitlements"
down_revision = "0041_admin_full_permissions"
branch_labels = None
depends_on = None

DEFAULT_MODULES = [
    "dashboard", "users", "doctors", "retailers", "stockists", "products",
    "competitors", "territories", "beats", "attendance", "gps_tracking",
    "mtp", "stp", "doctor_visits", "chemist_visits", "rcpa", "dcr",
    "orders", "stock_statement", "mr_targets", "ta_expenses", "leave_requests",
    "reports", "analytics", "notifications", "settings",
]


def upgrade() -> None:
    op.add_column("companies", sa.Column("subscription_start_date", sa.Date(), nullable=True))
    op.add_column("companies", sa.Column("subscription_expiry_date", sa.Date(), nullable=True))
    op.add_column("companies", sa.Column("storage_limit_mb", sa.Integer(), nullable=False, server_default="1024"))
    op.add_column(
        "companies",
        sa.Column(
            "enabled_modules",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    # Backfill existing tenant companies with all standard modules so no existing company loses access.
    conn = op.get_bind()
    conn.execute(
        sa.text("UPDATE companies SET enabled_modules = CAST(:mods AS jsonb) WHERE is_tenant = true"),
        {"mods": json.dumps(DEFAULT_MODULES)},
    )


def downgrade() -> None:
    op.drop_column("companies", "enabled_modules")
    op.drop_column("companies", "storage_limit_mb")
    op.drop_column("companies", "subscription_expiry_date")
    op.drop_column("companies", "subscription_start_date")
