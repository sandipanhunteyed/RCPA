"""visit configuration engine

Revision ID: 0022_visit_configuration
Revises: 0021_retailer_visit_core
Create Date: 2026-07-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0022_visit_configuration"
down_revision = "0021_retailer_visit_core"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "visit_templates",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("gps_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("checkin_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("checkout_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("minimum_accuracy", sa.Numeric(10, 2), nullable=True),
        sa.Column("allowed_radius", sa.Numeric(10, 2), nullable=True),
        sa.Column("radius_behavior", sa.String(length=20), nullable=False, server_default="warn"),
        sa.Column("manual_override_allowed", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("manual_override_reason_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("draft_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("auto_start_after_checkin", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("allow_cancel", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("allow_duplicate_visit_same_day", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("require_visit_outcome", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("require_product", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("require_doctor_reference", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("require_prescription", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("attachments_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("max_files", sa.Integer(), nullable=True),
        sa.Column("allowed_extensions", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("maximum_size", sa.Integer(), nullable=True),
        sa.Column("photo_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("notify_manager_submit", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("notify_admin_submit", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("notify_mr_approval", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("show_product_report", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("show_doctor_report", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("show_competitor_report", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("show_gps_report", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("role_visibility", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_visit_templates")),
    )
    op.create_index("ix_visit_templates_company_id", "visit_templates", ["company_id"])
    op.create_index("ix_visit_templates_company_active", "visit_templates", ["company_id", "is_active", "is_deleted"])
    op.create_index(
        "uq_visit_templates_company_default",
        "visit_templates",
        ["company_id"],
        unique=True,
        postgresql_where=sa.text("is_default AND NOT is_deleted"),
    )

    op.create_table(
        "visit_template_sections",
        sa.Column("visit_template_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("visit_templates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("section_key", sa.String(length=40), nullable=False),
        sa.Column("label", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("icon", sa.String(length=60), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_collapsible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_visit_template_sections")),
        sa.UniqueConstraint("visit_template_id", "section_key", name="uq_visit_template_sections_template_key"),
    )
    op.create_index("ix_visit_template_sections_visit_template_id", "visit_template_sections", ["visit_template_id"])
    op.create_index("ix_visit_template_sections_template_order", "visit_template_sections", ["visit_template_id", "sort_order"])

    op.create_table(
        "visit_template_fields",
        sa.Column("section_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("visit_template_sections.id", ondelete="CASCADE"), nullable=False),
        sa.Column("field_key", sa.String(length=120), nullable=False),
        sa.Column("label", sa.String(length=160), nullable=False),
        sa.Column("placeholder", sa.String(length=160), nullable=True),
        sa.Column("help_text", sa.Text(), nullable=True),
        sa.Column("field_type", sa.String(length=20), nullable=False, server_default="text"),
        sa.Column("required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("visible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("readonly", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("default_value", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("validation_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("options_source", sa.String(length=30), nullable=False, server_default="static"),
        sa.Column("options_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_visit_template_fields")),
        sa.UniqueConstraint("section_id", "field_key", name="uq_visit_template_fields_section_key"),
    )
    op.create_index("ix_visit_template_fields_section_id", "visit_template_fields", ["section_id"])
    op.create_index("ix_visit_template_fields_section_order", "visit_template_fields", ["section_id", "sort_order"])

    op.create_table(
        "visit_template_active_products",
        sa.Column("visit_template_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("visit_templates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_visit_template_active_products")),
        sa.UniqueConstraint("visit_template_id", "product_id", name="uq_visit_template_active_products_template_product"),
    )
    op.create_index("ix_visit_template_active_products_visit_template_id", "visit_template_active_products", ["visit_template_id"])
    op.create_index("ix_visit_template_active_products_product_id", "visit_template_active_products", ["product_id"])


def downgrade() -> None:
    op.drop_index("ix_visit_template_active_products_product_id", table_name="visit_template_active_products")
    op.drop_index("ix_visit_template_active_products_visit_template_id", table_name="visit_template_active_products")
    op.drop_table("visit_template_active_products")

    op.drop_index("ix_visit_template_fields_section_order", table_name="visit_template_fields")
    op.drop_index("ix_visit_template_fields_section_id", table_name="visit_template_fields")
    op.drop_table("visit_template_fields")

    op.drop_index("ix_visit_template_sections_template_order", table_name="visit_template_sections")
    op.drop_index("ix_visit_template_sections_visit_template_id", table_name="visit_template_sections")
    op.drop_table("visit_template_sections")

    op.drop_index("uq_visit_templates_company_default", table_name="visit_templates")
    op.drop_index("ix_visit_templates_company_active", table_name="visit_templates")
    op.drop_index("ix_visit_templates_company_id", table_name="visit_templates")
    op.drop_table("visit_templates")
