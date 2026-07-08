"""initial schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-07-08
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None

uuid_pk = lambda: sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False)
timestamps = lambda: [sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)]

field_type = sa.Enum("TEXT", "NUMBER", "PHONE", "DROPDOWN", "MULTI_SELECT", "DATE", "TEXTAREA", "BOOLEAN", "CURRENCY", "GPS", "FILE", name="fieldtype")
options_source = sa.Enum("STATIC", "RETAILER_MASTER", "COMPETITOR_MASTER", "DOCTOR_MASTER", "HOSPITAL_MASTER", "SPECIALITY_MASTER", "DEGREE_MASTER", "TERRITORY_MASTER", name="optionssource")
entry_status = sa.Enum("DRAFT", "SUBMITTED", "APPROVED", "REJECTED", name="entrystatus")


def scoped_columns():
    return [sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()), sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false())]


def upgrade() -> None:
    op.create_table("companies", uuid_pk(), sa.Column("name", sa.String(160), nullable=False), sa.Column("code", sa.String(40)), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()), sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()), *timestamps(), sa.UniqueConstraint("name"), sa.UniqueConstraint("code"))
    op.create_table("permissions", uuid_pk(), sa.Column("code", sa.String(120), nullable=False), sa.Column("description", sa.String(255)), *timestamps(), sa.UniqueConstraint("code"))
    op.create_table("roles", uuid_pk(), sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE")), sa.Column("name", sa.String(80), nullable=False), sa.Column("code", sa.String(40), nullable=False), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()), sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()), *timestamps())
    op.create_table("role_permissions", sa.Column("role_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True), sa.Column("permission_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True))

    op.create_table("products", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(160), nullable=False), sa.Column("sku", sa.String(80)), sa.Column("description", sa.Text()), *timestamps())
    op.create_table("territories", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(160), nullable=False), sa.Column("area", sa.String(160)), sa.Column("city", sa.String(120)), sa.Column("state", sa.String(120)), *timestamps())
    op.create_table("specialities", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(160), nullable=False), *timestamps())
    op.create_table("degrees", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(160), nullable=False), *timestamps())
    op.create_table("retailers", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(180), nullable=False), sa.Column("normalized_name", sa.String(180), nullable=False), sa.Column("phone", sa.String(32)), sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL")), sa.Column("address", sa.Text()), sa.Column("extra", postgresql.JSONB()), *timestamps(), sa.UniqueConstraint("company_id", "normalized_name", "territory_id", name="uq_retailer_normal_area"))
    op.create_table("competitors", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(180), nullable=False), sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL")), sa.Column("mrp", sa.Numeric(12, 2)), sa.Column("extra", postgresql.JSONB()), *timestamps())
    op.create_table("hospitals", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(180), nullable=False), sa.Column("normalized_name", sa.String(180), nullable=False), sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL")), sa.Column("address", sa.Text()), *timestamps())
    op.create_table("doctors", uuid_pk(), *scoped_columns(), sa.Column("name", sa.String(180), nullable=False), sa.Column("normalized_name", sa.String(180), nullable=False), sa.Column("speciality_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("specialities.id", ondelete="SET NULL")), sa.Column("degree_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("degrees.id", ondelete="SET NULL")), sa.Column("hospital_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("hospitals.id", ondelete="SET NULL")), sa.Column("phone", sa.String(32)), *timestamps())

    op.create_table("users", uuid_pk(), sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False), sa.Column("role_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("roles.id", ondelete="RESTRICT"), nullable=False), sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL")), sa.Column("manager_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")), sa.Column("name", sa.String(120), nullable=False), sa.Column("email", sa.String(180), nullable=False), sa.Column("phone", sa.String(32)), sa.Column("hashed_password", sa.String(255), nullable=False), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()), sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()), *timestamps(), sa.UniqueConstraint("email"))

    op.create_table("survey_templates", uuid_pk(), sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False), sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False), sa.Column("name", sa.String(160), nullable=False), sa.Column("description", sa.Text()), sa.Column("target_count", sa.Integer(), nullable=False, server_default="40"), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()), sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()), *timestamps())
    op.create_table("survey_template_fields", uuid_pk(), sa.Column("template_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("survey_templates.id", ondelete="CASCADE"), nullable=False), sa.Column("field_key", sa.String(120), nullable=False), sa.Column("label", sa.String(160), nullable=False), sa.Column("field_type", field_type, nullable=False), sa.Column("required", sa.Boolean(), nullable=False, server_default=sa.false()), sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"), sa.Column("placeholder", sa.String(160)), sa.Column("options_source", options_source, nullable=False), sa.Column("options_json", postgresql.JSONB()), sa.Column("auto_master_mapping", sa.String(120)), sa.Column("section", sa.String(80)), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()), *timestamps())
    op.create_table("survey_entries", uuid_pk(), sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False), sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="RESTRICT"), nullable=False), sa.Column("template_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("survey_templates.id", ondelete="RESTRICT"), nullable=False), sa.Column("submitted_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False), sa.Column("status", entry_status, nullable=False), sa.Column("retailer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("retailers.id", ondelete="SET NULL")), sa.Column("doctor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("doctors.id", ondelete="SET NULL")), sa.Column("hospital_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("hospitals.id", ondelete="SET NULL")), sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL")), sa.Column("gps_lat", sa.Float()), sa.Column("gps_lng", sa.Float()), sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()), sa.Column("rejection_reason", sa.Text()), *timestamps())
    op.create_table("survey_entry_values", uuid_pk(), sa.Column("survey_entry_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("survey_entries.id", ondelete="CASCADE"), nullable=False), sa.Column("field_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("survey_template_fields.id", ondelete="RESTRICT"), nullable=False), sa.Column("field_key", sa.String(120), nullable=False), sa.Column("value_text", sa.Text()), sa.Column("value_number", sa.Numeric(14, 2)), sa.Column("value_json", postgresql.JSONB()), *timestamps())
    op.create_table("survey_entry_competitors", uuid_pk(), sa.Column("survey_entry_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("survey_entries.id", ondelete="CASCADE"), nullable=False), sa.Column("competitor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("competitors.id", ondelete="SET NULL")), sa.Column("name", sa.String(180)), sa.Column("mrp", sa.Numeric(12, 2)), sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"), *timestamps())
    op.create_table("audit_logs", uuid_pk(), sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="SET NULL")), sa.Column("actor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL")), sa.Column("entity_type", sa.String(80), nullable=False), sa.Column("entity_id", postgresql.UUID(as_uuid=True)), sa.Column("action", sa.String(80), nullable=False), sa.Column("before", postgresql.JSONB()), sa.Column("after", postgresql.JSONB()), *timestamps())

    for table, cols in {
        "companies": ["name"], "permissions": ["code"], "roles": ["company_id"], "products": ["company_id"], "territories": ["company_id"], "retailers": ["company_id"], "users": ["company_id"], "survey_entries": ["company_id"], "audit_logs": ["company_id"]
    }.items():
        for col in cols:
            op.create_index(f"ix_{table}_{col}", table, [col])


def downgrade() -> None:
    for table in ["audit_logs", "survey_entry_competitors", "survey_entry_values", "survey_entries", "survey_template_fields", "survey_templates", "users", "doctors", "hospitals", "competitors", "retailers", "degrees", "specialities", "territories", "products", "role_permissions", "roles", "permissions", "companies"]:
        op.drop_table(table)
    entry_status.drop(op.get_bind(), checkfirst=True)
    options_source.drop(op.get_bind(), checkfirst=True)
    field_type.drop(op.get_bind(), checkfirst=True)