"""beat master

Revision ID: 0019_beat_master
Revises: 0018_doctor_practice
Create Date: 2026-07-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0019_beat_master"
down_revision = "0018_doctor_practice"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "beats",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_beats")),
        sa.UniqueConstraint("company_id", "territory_id", "name", "is_deleted", name="uq_beats_company_territory_name_deleted"),
    )
    op.create_index("ix_beats_company_id", "beats", ["company_id"])
    op.create_index("ix_beats_territory_id", "beats", ["territory_id"])
    op.create_index("ix_beats_name", "beats", ["name"])
    op.create_index("ix_beats_code", "beats", ["code"])
    op.create_index("ix_beats_company_active", "beats", ["company_id", "is_active", "is_deleted"])
    op.create_index("ix_beats_company_territory", "beats", ["company_id", "territory_id"])


def downgrade() -> None:
    op.drop_index("ix_beats_company_territory", table_name="beats")
    op.drop_index("ix_beats_company_active", table_name="beats")
    op.drop_index("ix_beats_code", table_name="beats")
    op.drop_index("ix_beats_name", table_name="beats")
    op.drop_index("ix_beats_territory_id", table_name="beats")
    op.drop_index("ix_beats_company_id", table_name="beats")
    op.drop_table("beats")
