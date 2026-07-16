"""extend survey template options sources

Revision ID: 0014_template_sources
Revises: 0013_workforce_hierarchy
Create Date: 2026-07-16 18:45:00.000000
"""

from __future__ import annotations

from alembic import op


revision = "0014_template_sources"
down_revision = "0013_workforce_hierarchy"
branch_labels = None
depends_on = None


NEW_VALUES = [
    "product_master",
    "company_master",
    "role_master",
    "employee_master",
    "division_master",
    "designation_master",
    "zone_master",
    "region_master",
]


def upgrade() -> None:
    for value in NEW_VALUES:
        op.execute(f"ALTER TYPE optionssource ADD VALUE IF NOT EXISTS '{value}'")


def downgrade() -> None:
    # PostgreSQL enum values cannot be removed safely without rebuilding the enum type.
    # This downgrade is intentionally a no-op for compatibility.
    pass
