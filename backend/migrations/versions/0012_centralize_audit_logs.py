"""centralize audit logs

Revision ID: 0012_centralize_audit_logs
Revises: 0011_reminder_delivery_phase
Create Date: 2026-07-15 14:20:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import uuid


revision = "0012_centralize_audit_logs"
down_revision = "0011_reminder_delivery_phase"
branch_labels = None
depends_on = None


def _column_exists(inspector, table_name: str, column_name: str) -> bool:
    return any(column["name"] == column_name for column in inspector.get_columns(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    new_columns = [
        ("actor_name_snapshot", sa.Column("actor_name_snapshot", sa.String(length=180), nullable=True)),
        ("actor_email_snapshot", sa.Column("actor_email_snapshot", sa.String(length=180), nullable=True)),
        ("actor_role_snapshot", sa.Column("actor_role_snapshot", sa.String(length=120), nullable=True)),
        ("module", sa.Column("module", sa.String(length=80), nullable=True)),
        ("entity_label", sa.Column("entity_label", sa.String(length=255), nullable=True)),
        ("description", sa.Column("description", sa.Text(), nullable=True)),
        ("changed_fields", sa.Column("changed_fields", postgresql.JSONB(astext_type=sa.Text()), nullable=True)),
        ("metadata", sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True)),
        ("ip_address", sa.Column("ip_address", sa.String(length=80), nullable=True)),
        ("user_agent", sa.Column("user_agent", sa.Text(), nullable=True)),
        ("request_id", sa.Column("request_id", sa.String(length=120), nullable=True)),
        ("session_id", sa.Column("session_id", sa.String(length=120), nullable=True)),
        ("route", sa.Column("route", sa.String(length=255), nullable=True)),
        ("http_method", sa.Column("http_method", sa.String(length=16), nullable=True)),
        ("status", sa.Column("status", sa.String(length=20), nullable=False, server_default="success")),
        ("error_message", sa.Column("error_message", sa.Text(), nullable=True)),
        ("occurred_at", sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())),
    ]
    for name, column in new_columns:
        if not _column_exists(inspector, "audit_logs", name):
            op.add_column("audit_logs", column)

    op.execute("UPDATE audit_logs SET occurred_at = COALESCE(occurred_at, created_at)")
    op.execute("UPDATE audit_logs SET status = COALESCE(NULLIF(status, ''), 'success')")
    op.execute("UPDATE audit_logs SET module = COALESCE(NULLIF(module, ''), CASE entity_type WHEN 'auth_session' THEN 'authentication' WHEN 'users' THEN 'users' WHEN 'roles' THEN 'roles' WHEN 'products' THEN 'masters' WHEN 'retailers' THEN 'masters' WHEN 'competitors' THEN 'masters' WHEN 'doctors' THEN 'masters' WHEN 'hospitals' THEN 'masters' WHEN 'territories' THEN 'masters' WHEN 'specialities' THEN 'masters' WHEN 'degrees' THEN 'masters' WHEN 'survey_entry' THEN 'survey' WHEN 'survey_template' THEN 'templates' WHEN 'survey_template_field' THEN 'templates' WHEN 'reminder' THEN 'reminders' WHEN 'report' THEN 'reports' WHEN 'notification' THEN 'notifications' ELSE COALESCE(entity_type, 'system') END)")
    op.execute("UPDATE audit_logs SET actor_name_snapshot = users.name, actor_email_snapshot = users.email, actor_role_snapshot = roles.name FROM users LEFT JOIN roles ON roles.id = users.role_id WHERE audit_logs.actor_id = users.id AND (audit_logs.actor_name_snapshot IS NULL OR audit_logs.actor_email_snapshot IS NULL OR audit_logs.actor_role_snapshot IS NULL)")

    op.create_index("ix_audit_company_occurred", "audit_logs", ["company_id", "occurred_at"], unique=False)
    op.create_index("ix_audit_actor_occurred", "audit_logs", ["actor_id", "occurred_at"], unique=False)
    op.create_index("ix_audit_module_occurred", "audit_logs", ["module", "occurred_at"], unique=False)
    op.create_index("ix_audit_action_occurred", "audit_logs", ["action", "occurred_at"], unique=False)
    op.create_index("ix_audit_entity_lookup", "audit_logs", ["entity_type", "entity_id"], unique=False)
    op.create_index("ix_audit_status_occurred", "audit_logs", ["status", "occurred_at"], unique=False)
    op.create_index("ix_audit_request_id", "audit_logs", ["request_id"], unique=False)

    permissions_table = sa.table(
        "permissions",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("code", sa.String(length=120)),
        sa.column("description", sa.String(length=255)),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    role_table = sa.table(
        "roles",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("code", sa.String(length=40)),
        sa.column("company_id", postgresql.UUID(as_uuid=True)),
    )
    role_permissions_table = sa.table(
        "role_permissions",
        sa.column("role_id", postgresql.UUID(as_uuid=True)),
        sa.column("permission_id", postgresql.UUID(as_uuid=True)),
    )

    audit_permissions = {
        "audit_logs.view": "Audit logs view",
        "audit_logs.view_sensitive": "Audit logs view sensitive",
        "audit_logs.export": "Audit logs export",
        "audit_logs.manage_retention": "Audit logs manage retention",
    }
    existing_permissions = {row.code: row.id for row in bind.execute(sa.select(permissions_table.c.code, permissions_table.c.id))}
    for code, description in audit_permissions.items():
        if code not in existing_permissions:
            permission_id = uuid.uuid4()
            bind.execute(permissions_table.insert().values(id=permission_id, code=code, description=description, created_at=sa.func.now(), updated_at=sa.func.now()))
            existing_permissions[code] = permission_id

    role_rows = bind.execute(sa.select(role_table.c.id, role_table.c.code)).all()
    existing_role_permissions = {(row.role_id, row.permission_id) for row in bind.execute(sa.select(role_permissions_table.c.role_id, role_permissions_table.c.permission_id))}
    for role_id, role_code in role_rows:
        assign_codes = []
        if role_code == "super_admin":
            assign_codes = list(audit_permissions.keys())
        elif role_code == "admin":
            assign_codes = ["audit_logs.view"]
        for code in assign_codes:
            pair = (role_id, existing_permissions[code])
            if pair not in existing_role_permissions:
                bind.execute(role_permissions_table.insert().values(role_id=role_id, permission_id=existing_permissions[code]))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    for index_name in [
        "ix_audit_request_id",
        "ix_audit_status_occurred",
        "ix_audit_entity_lookup",
        "ix_audit_action_occurred",
        "ix_audit_module_occurred",
        "ix_audit_actor_occurred",
        "ix_audit_company_occurred",
    ]:
        existing = {index["name"] for index in inspector.get_indexes("audit_logs")}
        if index_name in existing:
            op.drop_index(index_name, table_name="audit_logs")

    for column_name in [
        "occurred_at",
        "error_message",
        "status",
        "http_method",
        "route",
        "session_id",
        "request_id",
        "user_agent",
        "ip_address",
        "metadata",
        "changed_fields",
        "description",
        "entity_label",
        "module",
        "actor_role_snapshot",
        "actor_email_snapshot",
        "actor_name_snapshot",
    ]:
        if _column_exists(inspector, "audit_logs", column_name):
            op.drop_column("audit_logs", column_name)
