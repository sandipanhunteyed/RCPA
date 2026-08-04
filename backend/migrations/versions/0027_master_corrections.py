"""master_corrections

Revision ID: 0027_master_corrections
Revises: 0026_product_pricing
Create Date: 2026-08-04
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0027_master_corrections"
down_revision = "0026_product_pricing"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Company: form/import already expected these fields, backend was silently dropping them.
    op.add_column("companies", sa.Column("phone", sa.String(length=32), nullable=True))
    op.add_column("companies", sa.Column("email", sa.String(length=180), nullable=True))
    op.add_column("companies", sa.Column("address", sa.String(length=500), nullable=True))
    op.add_column("companies", sa.Column("gst", sa.String(length=60), nullable=True))
    op.add_column("companies", sa.Column("pan", sa.String(length=20), nullable=True))
    op.add_column("companies", sa.Column("website", sa.String(length=255), nullable=True))

    # Product: real pharmaceutical catalogue fields.
    op.add_column("products", sa.Column("manufacturer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="SET NULL"), nullable=True))
    op.add_column("products", sa.Column("product_group", sa.String(length=120), nullable=True))
    op.add_column("products", sa.Column("composition", sa.String(length=255), nullable=True))
    op.add_column("products", sa.Column("dosage_form", sa.String(length=80), nullable=True))
    op.add_column("products", sa.Column("unit_of_measure", sa.String(length=40), nullable=True))
    op.add_column("products", sa.Column("hsn_code", sa.String(length=20), nullable=True))
    op.add_column("products", sa.Column("launch_date", sa.Date(), nullable=True))
    op.add_column("products", sa.Column("marketing_status", sa.String(length=40), nullable=True))
    op.add_column("products", sa.Column("image_url", sa.String(length=500), nullable=True))
    op.create_index("ix_products_manufacturer_id", "products", ["manufacturer_id"])

    # Retailer: retailer_type classification.
    op.add_column("retailers", sa.Column("retailer_type", sa.String(length=60), nullable=True))

    # Hospital: beat assignment, mirroring Retailer.
    op.add_column("hospitals", sa.Column("beat_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("beats.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_hospitals_beat_id", "hospitals", ["beat_id"])

    # Holiday: optional territory scoping (null = company-wide).
    op.add_column("holidays", sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_holidays_territory_id", "holidays", ["territory_id"])


def downgrade() -> None:
    op.drop_index("ix_holidays_territory_id", table_name="holidays")
    op.drop_column("holidays", "territory_id")

    op.drop_index("ix_hospitals_beat_id", table_name="hospitals")
    op.drop_column("hospitals", "beat_id")

    op.drop_column("retailers", "retailer_type")

    op.drop_index("ix_products_manufacturer_id", table_name="products")
    op.drop_column("products", "image_url")
    op.drop_column("products", "marketing_status")
    op.drop_column("products", "launch_date")
    op.drop_column("products", "hsn_code")
    op.drop_column("products", "unit_of_measure")
    op.drop_column("products", "dosage_form")
    op.drop_column("products", "composition")
    op.drop_column("products", "product_group")
    op.drop_column("products", "manufacturer_id")

    op.drop_column("companies", "website")
    op.drop_column("companies", "pan")
    op.drop_column("companies", "gst")
    op.drop_column("companies", "address")
    op.drop_column("companies", "email")
    op.drop_column("companies", "phone")
