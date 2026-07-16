"""add uppercase optionssource enum names

Revision ID: 0015_optionssource_names
Revises: 0014_template_sources
Create Date: 2026-07-16 19:05:00.000000
"""

from __future__ import annotations

from alembic import op


revision = "0015_optionssource_names"
down_revision = "0014_template_sources"
branch_labels = None
depends_on = None


NEW_VALUES = [
    "PRODUCT_MASTER",
    "COMPANY_MASTER",
    "ROLE_MASTER",
    "EMPLOYEE_MASTER",
    "DIVISION_MASTER",
    "DESIGNATION_MASTER",
    "ZONE_MASTER",
    "REGION_MASTER",
]


def upgrade() -> None:
    for value in NEW_VALUES:
        op.execute(f"ALTER TYPE optionssource ADD VALUE IF NOT EXISTS '{value}'")


def downgrade() -> None:
    pass
