"""visit_template_types_default

Revision ID: 0044_visit_template_types_default
Revises: 0043_enterprise_field_ops
Create Date: 2026-12-16
"""

from alembic import op
import sqlalchemy as sa

revision = "0044_visit_types_default"
down_revision = "0043_enterprise_field_ops"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_visit_templates_company_default")
    op.create_index(
        "uq_visit_templates_company_type_default",
        "visit_templates",
        ["company_id", "visit_type"],
        unique=True,
        postgresql_where=sa.text("is_default AND NOT is_deleted"),
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_visit_templates_company_type_default")
    op.create_index(
        "uq_visit_templates_company_default",
        "visit_templates",
        ["company_id"],
        unique=True,
        postgresql_where=sa.text("is_default AND NOT is_deleted"),
    )
