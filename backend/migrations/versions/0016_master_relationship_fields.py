"""add relational master fields for products, retailers, competitors, hospitals, specialities, and degrees

Revision ID: 0016_master_relationship_fields
Revises: 0015_optionssource_names
Create Date: 2026-07-16 13:30:00.000000
"""

from __future__ import annotations

from alembic import context, op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0016_master_relationship_fields"
down_revision = "0015_optionssource_names"
branch_labels = None
depends_on = None


def _column_exists(inspector, table_name: str, column_name: str) -> bool:
    return any(column["name"] == column_name for column in inspector.get_columns(table_name))


def _index_names(inspector, table_name: str) -> set[str]:
    return {item["name"] for item in inspector.get_indexes(table_name)}


def upgrade() -> None:
    if context.is_offline_mode():
        raise RuntimeError("Offline mode is not supported for 0016_master_relationship_fields")

    bind = op.get_bind()
    inspector = sa.inspect(bind)

    additions: dict[str, list[sa.Column]] = {
        "products": [
            sa.Column("brand", sa.String(length=120), nullable=True),
            sa.Column("category", sa.String(length=120), nullable=True),
            sa.Column("pack", sa.String(length=120), nullable=True),
            sa.Column("strength", sa.String(length=120), nullable=True),
        ],
        "specialities": [
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
        ],
        "degrees": [
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("short_name", sa.String(length=60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
        ],
        "retailers": [
            sa.Column("retailer_code", sa.String(length=60), nullable=True),
            sa.Column("contact_person", sa.String(length=160), nullable=True),
            sa.Column("email", sa.String(length=180), nullable=True),
            sa.Column("pincode", sa.String(length=6), nullable=True),
            sa.Column("gst", sa.String(length=60), nullable=True),
            sa.Column("drug_license", sa.String(length=80), nullable=True),
        ],
        "competitors": [
            sa.Column("competitor_code", sa.String(length=60), nullable=True),
            sa.Column("company_master_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="SET NULL"), nullable=True),
            sa.Column("brand", sa.String(length=120), nullable=True),
            sa.Column("pack", sa.String(length=120), nullable=True),
            sa.Column("strength", sa.String(length=120), nullable=True),
            sa.Column("category", sa.String(length=120), nullable=True),
            sa.Column("ptr", sa.Numeric(12, 2), nullable=True),
            sa.Column("pts", sa.Numeric(12, 2), nullable=True),
        ],
        "hospitals": [
            sa.Column("hospital_code", sa.String(length=60), nullable=True),
            sa.Column("hospital_type", sa.String(length=80), nullable=True),
            sa.Column("ownership", sa.String(length=80), nullable=True),
            sa.Column("phone", sa.String(length=32), nullable=True),
            sa.Column("alternate_phone", sa.String(length=32), nullable=True),
            sa.Column("email", sa.String(length=180), nullable=True),
            sa.Column("departments", sa.Text(), nullable=True),
        ],
    }

    for table_name, columns in additions.items():
        for column in columns:
            if not _column_exists(inspector, table_name, column.name):
                op.add_column(table_name, column)
        inspector = sa.inspect(bind)

    indexes: list[tuple[str, str, list[str]]] = [
        ("ix_products_brand", "products", ["brand"]),
        ("ix_products_category", "products", ["category"]),
        ("ix_specialities_code", "specialities", ["code"]),
        ("ix_degrees_code", "degrees", ["code"]),
        ("ix_retailers_retailer_code", "retailers", ["retailer_code"]),
        ("ix_retailers_email", "retailers", ["email"]),
        ("ix_retailers_pincode", "retailers", ["pincode"]),
        ("ix_competitors_competitor_code", "competitors", ["competitor_code"]),
        ("ix_competitors_company_master_id", "competitors", ["company_master_id"]),
        ("ix_hospitals_hospital_code", "hospitals", ["hospital_code"]),
        ("ix_hospitals_phone", "hospitals", ["phone"]),
        ("ix_hospitals_email", "hospitals", ["email"]),
    ]
    for index_name, table_name, columns in indexes:
        if index_name not in _index_names(inspector, table_name):
            op.create_index(index_name, table_name, columns, unique=False)
        inspector = sa.inspect(bind)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    indexes = [
        ("ix_hospitals_email", "hospitals"),
        ("ix_hospitals_phone", "hospitals"),
        ("ix_hospitals_hospital_code", "hospitals"),
        ("ix_competitors_company_master_id", "competitors"),
        ("ix_competitors_competitor_code", "competitors"),
        ("ix_retailers_pincode", "retailers"),
        ("ix_retailers_email", "retailers"),
        ("ix_retailers_retailer_code", "retailers"),
        ("ix_degrees_code", "degrees"),
        ("ix_specialities_code", "specialities"),
        ("ix_products_category", "products"),
        ("ix_products_brand", "products"),
    ]
    for index_name, table_name in indexes:
        if index_name in _index_names(inspector, table_name):
            op.drop_index(index_name, table_name=table_name)
        inspector = sa.inspect(bind)

    for table_name, columns in [
        ("hospitals", ["departments", "email", "alternate_phone", "phone", "ownership", "hospital_type", "hospital_code"]),
        ("competitors", ["pts", "ptr", "category", "strength", "pack", "brand", "company_master_id", "competitor_code"]),
        ("retailers", ["drug_license", "gst", "pincode", "email", "contact_person", "retailer_code"]),
        ("degrees", ["description", "short_name", "code"]),
        ("specialities", ["description", "code"]),
        ("products", ["strength", "pack", "category", "brand"]),
    ]:
        existing = {column["name"] for column in inspector.get_columns(table_name)}
        for column_name in columns:
            if column_name in existing:
                op.drop_column(table_name, column_name)
        inspector = sa.inspect(bind)
