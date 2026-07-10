"""add role description field

Revision ID: 0004_role_description
Revises: 0003_territory_pincode
Create Date: 2026-07-09 19:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0004_role_description"
down_revision = "0003_territory_pincode"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("roles", sa.Column("description", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("roles", "description")
