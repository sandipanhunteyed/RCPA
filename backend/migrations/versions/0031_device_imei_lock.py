"""device_imei_lock

Revision ID: 0031_device_imei_lock
Revises: 0030_company_branding
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa

revision = "0031_device_imei_lock"
down_revision = "0030_company_branding"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("imei_lock_enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("users", sa.Column("registered_device_imei", sa.String(length=80), nullable=True))
    op.add_column("users", sa.Column("device_lock_enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.create_index("ix_users_registered_device_imei", "users", ["registered_device_imei"])


def downgrade() -> None:
    op.drop_index("ix_users_registered_device_imei", table_name="users")
    op.drop_column("users", "device_lock_enabled")
    op.drop_column("users", "registered_device_imei")
    op.drop_column("companies", "imei_lock_enabled")
