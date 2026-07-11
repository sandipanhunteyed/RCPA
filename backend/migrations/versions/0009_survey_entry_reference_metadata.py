"""add survey entry reference and submission metadata

Revision ID: 0009_phase_b3
Revises: 0008_phase_b2
Create Date: 2026-07-10 23:45:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0009_phase_b3"
down_revision = "0008_phase_b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("survey_entries", sa.Column("reference_code", sa.String(length=40), nullable=True))
    op.add_column("survey_entries", sa.Column("created_by", sa.UUID(), nullable=True))
    op.add_column("survey_entries", sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("survey_entries", sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))

    op.create_foreign_key("fk_survey_entries_created_by_users", "survey_entries", "users", ["created_by"], ["id"], ondelete="SET NULL")
    op.create_index("ix_survey_entries_reference_code", "survey_entries", ["reference_code"], unique=False)
    op.create_index("ix_survey_entries_created_by", "survey_entries", ["created_by"], unique=False)
    op.create_index("ix_survey_entries_submitted_at", "survey_entries", ["submitted_at"], unique=False)
    op.create_index("ix_survey_entries_archived_at", "survey_entries", ["archived_at"], unique=False)

    op.execute("UPDATE survey_entries SET created_by = submitted_by WHERE created_by IS NULL")
    op.execute(
        """
        WITH ranked AS (
            SELECT id,
                   company_id,
                   created_at,
                   ROW_NUMBER() OVER (
                       PARTITION BY company_id, DATE(created_at AT TIME ZONE 'Asia/Kolkata')
                       ORDER BY created_at, id
                   ) AS seq
            FROM survey_entries
        )
        UPDATE survey_entries AS se
        SET reference_code = 'RCPA-' || TO_CHAR((ranked.created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYYMMDD') || '-' || LPAD(ranked.seq::text, 4, '0')
        FROM ranked
        WHERE se.id = ranked.id AND se.reference_code IS NULL
        """
    )

    op.create_unique_constraint("uq_survey_entries_company_reference", "survey_entries", ["company_id", "reference_code"])
    op.create_index("ix_entries_company_status_submitted", "survey_entries", ["company_id", "status", "submitted_at"], unique=False)
    op.create_index("ix_entries_company_product_submitted", "survey_entries", ["company_id", "product_id", "submitted_at"], unique=False)
    op.create_index("ix_entries_submitted_by_submitted", "survey_entries", ["submitted_by", "submitted_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_entries_submitted_by_submitted", table_name="survey_entries")
    op.drop_index("ix_entries_company_product_submitted", table_name="survey_entries")
    op.drop_index("ix_entries_company_status_submitted", table_name="survey_entries")
    op.drop_constraint("uq_survey_entries_company_reference", "survey_entries", type_="unique")
    op.drop_index("ix_survey_entries_archived_at", table_name="survey_entries")
    op.drop_index("ix_survey_entries_submitted_at", table_name="survey_entries")
    op.drop_index("ix_survey_entries_created_by", table_name="survey_entries")
    op.drop_index("ix_survey_entries_reference_code", table_name="survey_entries")
    op.drop_constraint("fk_survey_entries_created_by_users", "survey_entries", type_="foreignkey")
    op.drop_column("survey_entries", "archived_at")
    op.drop_column("survey_entries", "submitted_at")
    op.drop_column("survey_entries", "created_by")
    op.drop_column("survey_entries", "reference_code")
