"""add doctor fields to default survey templates

Revision ID: 0008_phase_b2
Revises: 0007_phase_b1
Create Date: 2026-07-10 23:10:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import uuid


revision = "0008_phase_b2"
down_revision = "0007_phase_b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    templates = connection.execute(sa.text("SELECT id FROM survey_templates WHERE is_deleted = false")).mappings().all()
    for template in templates:
        template_id = template["id"]
        field_keys = set(connection.execute(sa.text("SELECT field_key FROM survey_template_fields WHERE template_id = :template_id"), {"template_id": template_id}).scalars().all())
        if "doctor_code" not in field_keys:
            connection.execute(sa.text("UPDATE survey_template_fields SET sort_order = sort_order + 1 WHERE template_id = :template_id AND sort_order >= 12"), {"template_id": template_id})
            connection.execute(
                sa.text(
                    """
                    INSERT INTO survey_template_fields (
                        id, template_id, field_key, label, field_type, required, sort_order, options_source,
                        auto_master_mapping, section, is_active, created_at, updated_at
                    ) VALUES (
                        :id, :template_id, 'doctor_code', 'Doctor Code', 'TEXT'::fieldtype, false, 12,
                        'STATIC'::optionssource, 'doctor.code', 'New Doctor', true, now(), now()
                    )
                    """
                ),
                {"id": str(uuid.uuid4()), "template_id": template_id},
            )
        if "doctor_phone" not in field_keys:
            connection.execute(sa.text("UPDATE survey_template_fields SET sort_order = sort_order + 1 WHERE template_id = :template_id AND sort_order >= 13"), {"template_id": template_id})
            connection.execute(
                sa.text(
                    """
                    INSERT INTO survey_template_fields (
                        id, template_id, field_key, label, field_type, required, sort_order, options_source,
                        auto_master_mapping, section, is_active, created_at, updated_at
                    ) VALUES (
                        :id, :template_id, 'doctor_phone', 'Doctor Phone', 'PHONE'::fieldtype, false, 13,
                        'STATIC'::optionssource, 'doctor.phone', 'New Doctor', true, now(), now()
                    )
                    """
                ),
                {"id": str(uuid.uuid4()), "template_id": template_id},
            )


def downgrade() -> None:
    connection = op.get_bind()
    connection.execute(sa.text("DELETE FROM survey_template_fields WHERE field_key IN ('doctor_code', 'doctor_phone')"))
