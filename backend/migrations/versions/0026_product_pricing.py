"""product_pricing

Revision ID: 0026_product_pricing
Revises: 0025_leave_management
Create Date: 2026-08-04
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0026_product_pricing"
down_revision = "0025_leave_management"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "product_prices",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("price_list_name", sa.String(length=120), nullable=True),
        sa.Column("mrp", sa.Numeric(12, 2), nullable=True),
        sa.Column("ptr", sa.Numeric(12, 2), nullable=True),
        sa.Column("pts", sa.Numeric(12, 2), nullable=True),
        sa.Column("distributor_price", sa.Numeric(12, 2), nullable=True),
        sa.Column("retailer_price", sa.Numeric(12, 2), nullable=True),
        sa.Column("tax_percent", sa.Numeric(5, 2), nullable=True),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_prices")),
    )
    op.create_index("ix_product_prices_company_id", "product_prices", ["company_id"])
    op.create_index("ix_product_prices_product_id", "product_prices", ["product_id"])
    op.create_index("ix_product_prices_effective_from", "product_prices", ["effective_from"])
    op.create_index("ix_product_prices_is_default", "product_prices", ["is_default"])
    op.create_index(
        "ix_product_prices_company_product_default",
        "product_prices",
        ["company_id", "product_id", "is_default", "is_active"],
    )

    op.add_column(
        "retailer_visit_products",
        sa.Column("product_price_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("product_prices.id", ondelete="SET NULL"), nullable=True),
    )
    op.create_index("ix_retailer_visit_products_product_price_id", "retailer_visit_products", ["product_price_id"])

    op.add_column("order_items", sa.Column("mrp_snapshot", sa.Numeric(12, 2), nullable=True))
    op.add_column("order_items", sa.Column("ptr_snapshot", sa.Numeric(12, 2), nullable=True))
    op.add_column("order_items", sa.Column("pts_snapshot", sa.Numeric(12, 2), nullable=True))
    op.add_column("order_items", sa.Column("tax_percent", sa.Numeric(5, 2), nullable=True))
    op.add_column("order_items", sa.Column("discount_amount", sa.Numeric(12, 2), nullable=True))
    op.add_column("order_items", sa.Column("scheme", sa.String(length=200), nullable=True))

    op.add_column("orders", sa.Column("subtotal_amount", sa.Numeric(14, 2), nullable=True))
    op.add_column("orders", sa.Column("discount_amount", sa.Numeric(14, 2), nullable=True))
    op.add_column("orders", sa.Column("tax_amount", sa.Numeric(14, 2), nullable=True))
    op.add_column("orders", sa.Column("grand_total", sa.Numeric(14, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "grand_total")
    op.drop_column("orders", "tax_amount")
    op.drop_column("orders", "discount_amount")
    op.drop_column("orders", "subtotal_amount")

    op.drop_column("order_items", "scheme")
    op.drop_column("order_items", "discount_amount")
    op.drop_column("order_items", "tax_percent")
    op.drop_column("order_items", "pts_snapshot")
    op.drop_column("order_items", "ptr_snapshot")
    op.drop_column("order_items", "mrp_snapshot")

    op.drop_index("ix_retailer_visit_products_product_price_id", table_name="retailer_visit_products")
    op.drop_column("retailer_visit_products", "product_price_id")

    op.drop_index("ix_product_prices_company_product_default", table_name="product_prices")
    op.drop_index("ix_product_prices_is_default", table_name="product_prices")
    op.drop_index("ix_product_prices_effective_from", table_name="product_prices")
    op.drop_index("ix_product_prices_product_id", table_name="product_prices")
    op.drop_index("ix_product_prices_company_id", table_name="product_prices")
    op.drop_table("product_prices")
