"""product_inventory

Revision ID: 0036_product_inventory
Revises: 0035_office_timings
Create Date: 2026-12-14
"""

from alembic import op
import sqlalchemy as sa

revision = "0036_product_inventory"
down_revision = "0035_office_timings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("products", sa.Column("opening_stock", sa.Numeric(12, 2), nullable=False, server_default="0"))
    op.add_column("products", sa.Column("purchased_stock", sa.Numeric(12, 2), nullable=False, server_default="0"))
    op.add_column("products", sa.Column("current_stock", sa.Numeric(12, 2), nullable=False, server_default="0"))
    op.add_column("products", sa.Column("reorder_level", sa.Numeric(12, 2), nullable=False, server_default="10"))


def downgrade() -> None:
    op.drop_column("products", "reorder_level")
    op.drop_column("products", "current_stock")
    op.drop_column("products", "purchased_stock")
    op.drop_column("products", "opening_stock")
