"""multi_company_tenant_onboarding

Revision ID: 0037_multi_company_tenant_onboarding
Revises: 0036_product_inventory
Create Date: 2026-12-15
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0037_tenant_onboarding"
down_revision = "0036_product_inventory"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("is_tenant", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column(
        "companies",
        sa.Column(
            "owner_company_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("companies.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_companies_is_tenant", "companies", ["is_tenant"])
    op.create_index("ix_companies_owner_company_id", "companies", ["owner_company_id"])

    # Mark all companies that currently own users as SaaS tenants, preserving manufacturer-only
    # rows in `companies` with is_tenant = false so existing product/competitor FKs stay valid.
    op.execute(
        """
        UPDATE companies
        SET is_tenant = true
        WHERE id IN (SELECT DISTINCT company_id FROM users WHERE company_id IS NOT NULL)
        """
    )


def downgrade() -> None:
    op.drop_index("ix_companies_owner_company_id", table_name="companies")
    op.drop_index("ix_companies_is_tenant", table_name="companies")
    op.drop_column("companies", "owner_company_id")
    op.drop_column("companies", "is_tenant")
