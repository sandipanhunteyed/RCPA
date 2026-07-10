"""add territory pincode hierarchy fields

Revision ID: 0003_territory_pincode
Revises: 0002_phase1_security_indexes
Create Date: 2026-07-09 18:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0003_territory_pincode"
down_revision = "0002_phase1_security_indexes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("territories", sa.Column("pincode", sa.String(length=6), nullable=True))
    op.add_column("territories", sa.Column("district", sa.String(length=120), nullable=True))
    op.add_column("territories", sa.Column("region", sa.String(length=120), nullable=True))
    op.add_column("territories", sa.Column("zone", sa.String(length=120), nullable=True))
    op.add_column("territories", sa.Column("beat", sa.String(length=120), nullable=True))
    op.create_index("ix_territories_company_pincode", "territories", ["company_id", "pincode"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_territories_company_pincode", table_name="territories")
    op.drop_column("territories", "beat")
    op.drop_column("territories", "zone")
    op.drop_column("territories", "region")
    op.drop_column("territories", "district")
    op.drop_column("territories", "pincode")
