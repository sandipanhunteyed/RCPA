"""simplify survey workflow and seed default permissions

Revision ID: 0006_phase_a
Revises: 0005_notification_system
Create Date: 2026-07-10 18:30:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import uuid


revision = "0006_phase_a"
down_revision = "0005_notification_system"
branch_labels = None
depends_on = None


ALL_PERMISSIONS = {
    "dashboard.view",
    "survey.view", "survey.create", "survey.edit", "survey.delete", "survey.manage", "survey.import", "survey.export",
    "products.view", "products.create", "products.edit", "products.delete", "products.manage", "products.import", "products.export",
    "retailers.view", "retailers.create", "retailers.edit", "retailers.delete", "retailers.manage", "retailers.import", "retailers.export",
    "doctors.view", "doctors.create", "doctors.edit", "doctors.delete", "doctors.manage", "doctors.import", "doctors.export",
    "hospitals.view", "hospitals.create", "hospitals.edit", "hospitals.delete", "hospitals.manage", "hospitals.import", "hospitals.export",
    "competitors.view", "competitors.create", "competitors.edit", "competitors.delete", "competitors.manage", "competitors.import", "competitors.export",
    "territories.view", "territories.create", "territories.edit", "territories.delete", "territories.manage", "territories.import", "territories.export",
    "specialities.view", "specialities.create", "specialities.edit", "specialities.delete", "specialities.manage", "specialities.import", "specialities.export",
    "degrees.view", "degrees.create", "degrees.edit", "degrees.delete", "degrees.manage", "degrees.import", "degrees.export",
    "templates.view", "templates.create", "templates.edit", "templates.delete", "templates.manage",
    "users.view", "users.create", "users.edit", "users.delete", "users.manage",
    "roles.view", "roles.create", "roles.edit", "roles.delete", "roles.manage",
    "imports.view", "imports.import", "imports.manage",
    "exports.view", "exports.export", "exports.manage",
    "reports.view", "reports.export", "reports.manage",
    "notifications.view", "notifications.manage",
    "settings.view", "settings.edit", "settings.manage",
    "profile.view", "profile.edit",
}

ROLE_PERMISSIONS = {
    "super_admin": sorted(ALL_PERMISSIONS),
    "admin": [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit", "survey.delete", "survey.manage", "survey.import", "survey.export",
        "products.view", "products.create", "products.edit", "products.delete", "products.manage", "products.import", "products.export",
        "retailers.view", "retailers.create", "retailers.edit", "retailers.delete", "retailers.manage", "retailers.import", "retailers.export",
        "doctors.view", "doctors.create", "doctors.edit", "doctors.delete", "doctors.manage", "doctors.import", "doctors.export",
        "hospitals.view", "hospitals.create", "hospitals.edit", "hospitals.delete", "hospitals.manage", "hospitals.import", "hospitals.export",
        "competitors.view", "competitors.create", "competitors.edit", "competitors.delete", "competitors.manage", "competitors.import", "competitors.export",
        "territories.view", "territories.create", "territories.edit", "territories.delete", "territories.manage", "territories.import", "territories.export",
        "specialities.view", "specialities.create", "specialities.edit", "specialities.delete", "specialities.manage", "specialities.import", "specialities.export",
        "degrees.view", "degrees.create", "degrees.edit", "degrees.delete", "degrees.manage", "degrees.import", "degrees.export",
        "templates.view", "templates.create", "templates.edit", "templates.delete", "templates.manage",
        "users.view", "users.create", "users.edit", "users.delete", "users.manage",
        "roles.view", "roles.create", "roles.edit", "roles.manage",
        "notifications.view", "notifications.manage",
        "settings.view", "settings.manage",
    ],
    "manager": [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit", "survey.export",
        "products.view",
        "retailers.view", "retailers.create", "retailers.edit",
        "doctors.view", "doctors.create", "doctors.edit",
        "hospitals.view", "hospitals.create", "hospitals.edit",
        "competitors.view", "competitors.create", "competitors.edit",
        "territories.view", "territories.create", "territories.edit",
        "specialities.view", "specialities.create", "specialities.edit",
        "degrees.view", "degrees.create", "degrees.edit",
        "notifications.view",
    ],
    "field_staff": [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit",
        "products.view",
        "retailers.view", "retailers.create",
        "doctors.view", "doctors.create",
        "hospitals.view", "hospitals.create",
        "competitors.view",
        "territories.view",
        "specialities.view",
        "degrees.view",
        "notifications.view",
        "profile.view", "profile.edit",
    ],
}


def upgrade() -> None:
    op.execute("UPDATE survey_entries SET status = 'SUBMITTED'::entrystatus WHERE status::text = 'APPROVED'")
    op.execute("UPDATE survey_entries SET status = 'DRAFT'::entrystatus WHERE status::text = 'REJECTED'")

    op.execute("ALTER TYPE entrystatus RENAME TO entrystatus_old")
    new_status = postgresql.ENUM("DRAFT", "SUBMITTED", "ARCHIVED", name="entrystatus")
    new_status.create(op.get_bind(), checkfirst=False)
    op.execute(
        "ALTER TABLE survey_entries ALTER COLUMN status TYPE entrystatus USING "
        "CASE status::text WHEN 'DRAFT' THEN 'DRAFT'::entrystatus WHEN 'SUBMITTED' THEN 'SUBMITTED'::entrystatus ELSE 'ARCHIVED'::entrystatus END"
    )
    op.execute("DROP TYPE entrystatus_old")

    connection = op.get_bind()
    permission_rows = {}
    for code in sorted(ALL_PERMISSIONS):
        permission_id = connection.execute(sa.text("SELECT id FROM permissions WHERE code = :code"), {"code": code}).scalar()
        if not permission_id:
            permission_id = connection.execute(
                sa.text("INSERT INTO permissions (id, code, description, created_at, updated_at) VALUES (:id, :code, :description, now(), now()) RETURNING id"),
                {"id": str(uuid.uuid4()), "code": code, "description": code.replace('.', ' ').replace('_', ' ').title()},
            ).scalar_one()
        permission_rows[code] = permission_id

    for role_code, codes in ROLE_PERMISSIONS.items():
        role_ids = connection.execute(sa.text("SELECT id FROM roles WHERE code = :code AND is_deleted = false"), {"code": role_code}).scalars().all()
        for role_id in role_ids:
            for code in codes:
                permission_id = permission_rows[code]
                exists = connection.execute(
                    sa.text("SELECT 1 FROM role_permissions WHERE role_id = :role_id AND permission_id = :permission_id"),
                    {"role_id": role_id, "permission_id": permission_id},
                ).scalar()
                if not exists:
                    connection.execute(
                        sa.text("INSERT INTO role_permissions (role_id, permission_id) VALUES (:role_id, :permission_id)"),
                        {"role_id": role_id, "permission_id": permission_id},
                    )


def downgrade() -> None:
    op.execute("ALTER TYPE entrystatus RENAME TO entrystatus_old")
    old_status = postgresql.ENUM("DRAFT", "SUBMITTED", "APPROVED", "REJECTED", name="entrystatus")
    old_status.create(op.get_bind(), checkfirst=False)
    op.execute(
        "ALTER TABLE survey_entries ALTER COLUMN status TYPE entrystatus USING "
        "CASE status::text WHEN 'DRAFT' THEN 'DRAFT'::entrystatus WHEN 'SUBMITTED' THEN 'SUBMITTED'::entrystatus WHEN 'ARCHIVED' THEN 'APPROVED'::entrystatus ELSE 'DRAFT'::entrystatus END"
    )
    op.execute("DROP TYPE entrystatus_old")
