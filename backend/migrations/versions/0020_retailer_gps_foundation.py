"""retailer gps foundation

Revision ID: 0020_retailer_gps_foundation
Revises: 0019_beat_master
Create Date: 2026-07-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0020_retailer_gps_foundation"
down_revision = "0019_beat_master"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("retailers", sa.Column("latitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("retailers", sa.Column("longitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("retailers", sa.Column("location_accuracy_meters", sa.Numeric(10, 2), nullable=True))
    op.add_column("retailers", sa.Column("location_source", sa.String(length=20), nullable=True))
    op.add_column("retailers", sa.Column("location_captured_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("retailers", sa.Column("location_captured_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("retailers", sa.Column("location_verification_status", sa.String(length=20), nullable=True, server_default="unverified"))
    op.add_column("retailers", sa.Column("city", sa.String(length=120), nullable=True))
    op.add_column("retailers", sa.Column("district", sa.String(length=120), nullable=True))
    op.add_column("retailers", sa.Column("state", sa.String(length=120), nullable=True))
    op.add_column("retailers", sa.Column("beat_id", postgresql.UUID(as_uuid=True), nullable=True))

    op.create_foreign_key(op.f("fk_retailers_location_captured_by_users"), "retailers", "users", ["location_captured_by"], ["id"], ondelete="SET NULL")
    op.create_foreign_key(op.f("fk_retailers_beat_id_beats"), "retailers", "beats", ["beat_id"], ["id"], ondelete="SET NULL")

    op.create_index("ix_retailers_location_captured_by", "retailers", ["location_captured_by"])
    op.create_index("ix_retailers_beat_id", "retailers", ["beat_id"])
    op.create_index("ix_retailers_company_beat", "retailers", ["company_id", "beat_id"])


def downgrade() -> None:
    op.drop_index("ix_retailers_company_beat", table_name="retailers")
    op.drop_index("ix_retailers_beat_id", table_name="retailers")
    op.drop_index("ix_retailers_location_captured_by", table_name="retailers")

    op.drop_constraint(op.f("fk_retailers_beat_id_beats"), "retailers", type_="foreignkey")
    op.drop_constraint(op.f("fk_retailers_location_captured_by_users"), "retailers", type_="foreignkey")

    op.drop_column("retailers", "beat_id")
    op.drop_column("retailers", "state")
    op.drop_column("retailers", "district")
    op.drop_column("retailers", "city")
    op.drop_column("retailers", "location_verification_status")
    op.drop_column("retailers", "location_captured_by")
    op.drop_column("retailers", "location_captured_at")
    op.drop_column("retailers", "location_source")
    op.drop_column("retailers", "location_accuracy_meters")
    op.drop_column("retailers", "longitude")
    op.drop_column("retailers", "latitude")
