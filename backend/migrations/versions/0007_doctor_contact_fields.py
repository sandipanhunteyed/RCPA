"""add doctor contact fields and codes

Revision ID: 0007_phase_b1
Revises: 0006_phase_a
Create Date: 2026-07-10 22:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0007_phase_b1"
down_revision = "0006_phase_a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("doctors", sa.Column("doctor_code", sa.String(length=40), nullable=True))
    op.add_column("doctors", sa.Column("territory_id", sa.UUID(), nullable=True))
    op.add_column("doctors", sa.Column("alternate_phone", sa.String(length=32), nullable=True))
    op.add_column("doctors", sa.Column("email", sa.String(length=180), nullable=True))
    op.add_column("doctors", sa.Column("registration_number", sa.String(length=80), nullable=True))
    op.add_column("doctors", sa.Column("clinic", sa.String(length=180), nullable=True))
    op.add_column("doctors", sa.Column("address", sa.Text(), nullable=True))
    op.add_column("doctors", sa.Column("city", sa.String(length=120), nullable=True))
    op.add_column("doctors", sa.Column("district", sa.String(length=120), nullable=True))
    op.add_column("doctors", sa.Column("state", sa.String(length=120), nullable=True))
    op.add_column("doctors", sa.Column("pincode", sa.String(length=6), nullable=True))

    op.create_foreign_key("fk_doctors_territory_id_territories", "doctors", "territories", ["territory_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_doctors_doctor_code", "doctors", ["doctor_code"], unique=False)
    op.create_index("ix_doctors_territory_id", "doctors", ["territory_id"], unique=False)
    op.create_index("ix_doctors_alternate_phone", "doctors", ["alternate_phone"], unique=False)
    op.create_index("ix_doctors_email", "doctors", ["email"], unique=False)
    op.create_index("ix_doctors_registration_number", "doctors", ["registration_number"], unique=False)
    op.create_index("ix_doctors_pincode", "doctors", ["pincode"], unique=False)
    op.create_index("ix_doctors_company_phone", "doctors", ["company_id", "phone"], unique=False)

    op.execute(
        """
        WITH ordered AS (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY created_at, id) AS seq
            FROM doctors
        )
        UPDATE doctors AS d
        SET doctor_code = 'DOC-' || LPAD(ordered.seq::text, 6, '0')
        FROM ordered
        WHERE d.id = ordered.id AND (d.doctor_code IS NULL OR d.doctor_code = '')
        """
    )

    op.alter_column("doctors", "doctor_code", nullable=False)
    op.create_unique_constraint("uq_doctors_company_code_deleted", "doctors", ["company_id", "doctor_code", "is_deleted"])


def downgrade() -> None:
    op.drop_constraint("uq_doctors_company_code_deleted", "doctors", type_="unique")
    op.drop_index("ix_doctors_company_phone", table_name="doctors")
    op.drop_index("ix_doctors_pincode", table_name="doctors")
    op.drop_index("ix_doctors_registration_number", table_name="doctors")
    op.drop_index("ix_doctors_email", table_name="doctors")
    op.drop_index("ix_doctors_alternate_phone", table_name="doctors")
    op.drop_index("ix_doctors_territory_id", table_name="doctors")
    op.drop_index("ix_doctors_doctor_code", table_name="doctors")
    op.drop_constraint("fk_doctors_territory_id_territories", "doctors", type_="foreignkey")

    op.drop_column("doctors", "pincode")
    op.drop_column("doctors", "state")
    op.drop_column("doctors", "district")
    op.drop_column("doctors", "city")
    op.drop_column("doctors", "address")
    op.drop_column("doctors", "clinic")
    op.drop_column("doctors", "registration_number")
    op.drop_column("doctors", "email")
    op.drop_column("doctors", "alternate_phone")
    op.drop_column("doctors", "territory_id")
    op.drop_column("doctors", "doctor_code")
