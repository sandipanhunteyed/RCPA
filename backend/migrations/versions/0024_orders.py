"""orders

Revision ID: 0024_orders
Revises: 0023_attendance
Create Date: 2026-07-28
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0024_orders"
down_revision = "0023_attendance"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "orders",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("order_reference", sa.String(length=60), nullable=False),
        sa.Column("retailer_visit_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailer_visits.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True),
        sa.Column("mr_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("order_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orders")),
        sa.UniqueConstraint("company_id", "order_reference", name="uq_orders_company_reference"),
        sa.UniqueConstraint("retailer_visit_id", name="uq_orders_retailer_visit"),
    )
    op.create_index("ix_orders_company_id", "orders", ["company_id"])
    op.create_index("ix_orders_order_reference", "orders", ["order_reference"])
    op.create_index("ix_orders_retailer_visit_id", "orders", ["retailer_visit_id"])
    op.create_index("ix_orders_retailer_id", "orders", ["retailer_id"])
    op.create_index("ix_orders_territory_id", "orders", ["territory_id"])
    op.create_index("ix_orders_beat_id", "orders", ["beat_id"])
    op.create_index("ix_orders_mr_user_id", "orders", ["mr_user_id"])
    op.create_index("ix_orders_order_date", "orders", ["order_date"])
    op.create_index("ix_orders_status", "orders", ["status"])
    op.create_index("ix_orders_company_status_date", "orders", ["company_id", "status", "order_date"])
    op.create_index("ix_orders_company_mr_status", "orders", ["company_id", "mr_user_id", "status"])
    op.create_index("ix_orders_company_retailer_date", "orders", ["company_id", "retailer_id", "order_date"])

    op.create_table(
        "order_items",
        sa.Column("order_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("retailer_visit_product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailer_visit_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("quantity", sa.Numeric(12, 2), nullable=False),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=True),
        sa.Column("line_amount", sa.Numeric(14, 2), nullable=True),
        sa.Column("row_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_items")),
    )
    op.create_index("ix_order_items_order_id", "order_items", ["order_id"])
    op.create_index("ix_order_items_product_id", "order_items", ["product_id"])
    op.create_index("ix_order_items_retailer_visit_product_id", "order_items", ["retailer_visit_product_id"])


def downgrade() -> None:
    op.drop_index("ix_order_items_retailer_visit_product_id", table_name="order_items")
    op.drop_index("ix_order_items_product_id", table_name="order_items")
    op.drop_index("ix_order_items_order_id", table_name="order_items")
    op.drop_table("order_items")

    op.drop_index("ix_orders_company_retailer_date", table_name="orders")
    op.drop_index("ix_orders_company_mr_status", table_name="orders")
    op.drop_index("ix_orders_company_status_date", table_name="orders")
    op.drop_index("ix_orders_status", table_name="orders")
    op.drop_index("ix_orders_order_date", table_name="orders")
    op.drop_index("ix_orders_mr_user_id", table_name="orders")
    op.drop_index("ix_orders_beat_id", table_name="orders")
    op.drop_index("ix_orders_territory_id", table_name="orders")
    op.drop_index("ix_orders_retailer_id", table_name="orders")
    op.drop_index("ix_orders_retailer_visit_id", table_name="orders")
    op.drop_index("ix_orders_order_reference", table_name="orders")
    op.drop_index("ix_orders_company_id", table_name="orders")
    op.drop_table("orders")
