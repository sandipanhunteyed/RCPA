"""company_branding

Revision ID: 0030_company_branding
Revises: 0029_client_requirements
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa

revision = "0030_company_branding"
down_revision = "0029_client_requirements"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("logo_url", sa.Text(), nullable=True))
    op.add_column("companies", sa.Column("brand_tagline", sa.String(length=120), nullable=True))
    op.add_column("companies", sa.Column("primary_color", sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column("companies", "primary_color")
    op.drop_column("companies", "brand_tagline")
    op.drop_column("companies", "logo_url")
