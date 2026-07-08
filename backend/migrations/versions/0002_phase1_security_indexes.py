"""phase 1 security and master indexes

Revision ID: 0002_phase1_security_indexes
Revises: 0001_initial
Create Date: 2026-07-08
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_phase1_security_indexes"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "refresh_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("replaced_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("refresh_sessions.id", ondelete="SET NULL")),
        sa.Column("user_agent", sa.String(255)),
        sa.Column("ip_address", sa.String(80)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_refresh_sessions_token_hash"),
    )
    op.create_index("ix_refresh_sessions_user_active", "refresh_sessions", ["user_id", "revoked_at", "expires_at"])
    op.create_index("ix_refresh_sessions_company_user", "refresh_sessions", ["company_id", "user_id"])

    op.drop_constraint("uq_retailer_normal_area", "retailers", type_="unique")
    op.create_unique_constraint("uq_products_company_name_deleted", "products", ["company_id", "name", "is_deleted"])
    op.create_unique_constraint("uq_territories_company_name_area_deleted", "territories", ["company_id", "name", "area", "is_deleted"])
    op.create_unique_constraint("uq_specialities_company_name_deleted", "specialities", ["company_id", "name", "is_deleted"])
    op.create_unique_constraint("uq_degrees_company_name_deleted", "degrees", ["company_id", "name", "is_deleted"])
    op.create_unique_constraint("uq_retailer_normal_area_deleted", "retailers", ["company_id", "normalized_name", "territory_id", "is_deleted"])
    op.create_unique_constraint("uq_competitors_company_product_name_deleted", "competitors", ["company_id", "product_id", "name", "is_deleted"])
    op.create_unique_constraint("uq_hospitals_company_name_area_deleted", "hospitals", ["company_id", "normalized_name", "territory_id", "is_deleted"])
    op.create_unique_constraint("uq_doctors_company_name_degree_hospital_deleted", "doctors", ["company_id", "normalized_name", "degree_id", "hospital_id", "is_deleted"])
    op.create_unique_constraint("uq_templates_company_product_name_deleted", "survey_templates", ["company_id", "product_id", "name", "is_deleted"])
    op.create_unique_constraint("uq_template_fields_template_key", "survey_template_fields", ["template_id", "field_key"])

    for name, table, cols in [
        ("ix_products_company_active", "products", ["company_id", "is_active", "is_deleted"]),
        ("ix_territories_company_active", "territories", ["company_id", "is_active", "is_deleted"]),
        ("ix_retailers_company_phone_area", "retailers", ["company_id", "phone", "territory_id"]),
        ("ix_retailers_company_active", "retailers", ["company_id", "is_active", "is_deleted"]),
        ("ix_competitors_company_active", "competitors", ["company_id", "is_active", "is_deleted"]),
        ("ix_hospitals_company_active", "hospitals", ["company_id", "is_active", "is_deleted"]),
        ("ix_doctors_company_active", "doctors", ["company_id", "is_active", "is_deleted"]),
        ("ix_templates_company_product_active", "survey_templates", ["company_id", "product_id", "is_active", "is_deleted"]),
        ("ix_template_fields_template_order", "survey_template_fields", ["template_id", "sort_order", "is_active"]),
        ("ix_entries_company_product_status_created", "survey_entries", ["company_id", "product_id", "status", "created_at"]),
        ("ix_entries_company_user_status", "survey_entries", ["company_id", "submitted_by", "status"]),
        ("ix_entries_company_territory_status", "survey_entries", ["company_id", "territory_id", "status"]),
        ("ix_entry_values_entry_key", "survey_entry_values", ["survey_entry_id", "field_key"]),
        ("ix_entry_competitors_entry_order", "survey_entry_competitors", ["survey_entry_id", "sort_order"]),
        ("ix_audit_company_entity", "audit_logs", ["company_id", "entity_type", "entity_id", "created_at"]),
    ]:
        op.create_index(name, table, cols)


def downgrade() -> None:
    for name, table in [
        ("ix_audit_company_entity", "audit_logs"),
        ("ix_entry_competitors_entry_order", "survey_entry_competitors"),
        ("ix_entry_values_entry_key", "survey_entry_values"),
        ("ix_entries_company_territory_status", "survey_entries"),
        ("ix_entries_company_user_status", "survey_entries"),
        ("ix_entries_company_product_status_created", "survey_entries"),
        ("ix_template_fields_template_order", "survey_template_fields"),
        ("ix_templates_company_product_active", "survey_templates"),
        ("ix_doctors_company_active", "doctors"),
        ("ix_hospitals_company_active", "hospitals"),
        ("ix_competitors_company_active", "competitors"),
        ("ix_retailers_company_active", "retailers"),
        ("ix_retailers_company_phone_area", "retailers"),
        ("ix_territories_company_active", "territories"),
        ("ix_products_company_active", "products"),
    ]:
        op.drop_index(name, table_name=table)
    for name, table in [
        ("uq_template_fields_template_key", "survey_template_fields"),
        ("uq_templates_company_product_name_deleted", "survey_templates"),
        ("uq_doctors_company_name_degree_hospital_deleted", "doctors"),
        ("uq_hospitals_company_name_area_deleted", "hospitals"),
        ("uq_competitors_company_product_name_deleted", "competitors"),
        ("uq_retailer_normal_area_deleted", "retailers"),
        ("uq_degrees_company_name_deleted", "degrees"),
        ("uq_specialities_company_name_deleted", "specialities"),
        ("uq_territories_company_name_area_deleted", "territories"),
        ("uq_products_company_name_deleted", "products"),
    ]:
        op.drop_constraint(name, table, type_="unique")
    op.create_unique_constraint("uq_retailer_normal_area", "retailers", ["company_id", "normalized_name", "territory_id"])
    op.drop_table("refresh_sessions")