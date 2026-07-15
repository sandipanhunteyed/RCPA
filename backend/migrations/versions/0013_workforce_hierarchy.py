"""add workforce hierarchy and employee assignments

Revision ID: 0013_workforce_hierarchy
Revises: 0012_centralize_audit_logs
Create Date: 2026-07-15 18:30:00.000000
"""

from __future__ import annotations

import uuid

from alembic import context, op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0013_workforce_hierarchy"
down_revision = "0012_centralize_audit_logs"
branch_labels = None
depends_on = None


WORKFORCE_PERMISSIONS = {
    "workforce.view": "Workforce view",
    "workforce.create": "Workforce create",
    "workforce.edit": "Workforce edit",
    "workforce.deactivate": "Workforce deactivate",
    "workforce.assign_manager": "Workforce assign manager",
    "workforce.assign_territory": "Workforce assign territory",
    "workforce.view_hierarchy": "Workforce view hierarchy",
    "workforce.export": "Workforce export",
    "workforce.import": "Workforce import",
}


def _column_exists(inspector, table_name: str, column_name: str) -> bool:
    return any(column["name"] == column_name for column in inspector.get_columns(table_name))


def _index_names(inspector, table_name: str) -> set[str]:
    return {item["name"] for item in inspector.get_indexes(table_name)}


def _table_exists(inspector, table_name: str) -> bool:
    return table_name in inspector.get_table_names()


def _create_workforce_tables() -> None:
    op.create_table(
        "divisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_divisions_company_name_deleted"),
        sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_divisions_company_code_deleted"),
    )
    op.create_table(
        "designations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_designations_company_name_deleted"),
        sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_designations_company_code_deleted"),
    )
    op.create_table(
        "zones",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_zones_company_name_deleted"),
        sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_zones_company_code_deleted"),
    )
    op.create_table(
        "regions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("zone_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("zones.id", ondelete="SET NULL"), nullable=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=60), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_regions_company_name_deleted"),
        sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_regions_company_code_deleted"),
    )
    op.create_table(
        "employee_manager_assignments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("manager_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("assigned_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "employee_territory_assignments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("assigned_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def _add_workforce_columns() -> None:
    op.add_column("users", sa.Column("employee_code", sa.String(length=40), nullable=True))
    op.add_column("users", sa.Column("designation_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("designations.id", ondelete="SET NULL"), nullable=True))
    op.add_column("users", sa.Column("division_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("divisions.id", ondelete="SET NULL"), nullable=True))
    op.add_column("users", sa.Column("work_type", sa.String(length=40), nullable=True))
    op.add_column("users", sa.Column("joining_date", sa.Date(), nullable=True))
    op.add_column("users", sa.Column("employment_status", sa.String(length=40), nullable=True))
    op.add_column("territories", sa.Column("zone_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("zones.id", ondelete="SET NULL"), nullable=True))
    op.add_column("territories", sa.Column("region_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("regions.id", ondelete="SET NULL"), nullable=True))


def _create_workforce_indexes() -> None:
    op.create_index("ix_divisions_company_active", "divisions", ["company_id", "is_active", "is_deleted"], unique=False)
    op.create_index("ix_designations_company_active", "designations", ["company_id", "is_active", "is_deleted"], unique=False)
    op.create_index("ix_zones_company_active", "zones", ["company_id", "is_active", "is_deleted"], unique=False)
    op.create_index("ix_regions_company_active", "regions", ["company_id", "is_active", "is_deleted"], unique=False)
    op.create_index("ix_emp_manager_company_user_active", "employee_manager_assignments", ["company_id", "user_id", "is_active"], unique=False)
    op.create_index("ix_emp_manager_company_manager_active", "employee_manager_assignments", ["company_id", "manager_id", "is_active"], unique=False)
    op.create_index("ix_emp_territory_company_user_active", "employee_territory_assignments", ["company_id", "user_id", "is_active"], unique=False)
    op.create_index("ix_emp_territory_company_territory_active", "employee_territory_assignments", ["company_id", "territory_id", "is_active"], unique=False)
    op.create_index("ix_users_company_employee_code", "users", ["company_id", "employee_code"], unique=False)
    op.create_index("ix_emp_manager_effective_window", "employee_manager_assignments", ["effective_from", "effective_to"], unique=False)
    op.create_index("ix_emp_territory_effective_window", "employee_territory_assignments", ["effective_from", "effective_to"], unique=False)
    op.create_unique_constraint("uq_users_company_employee_code", "users", ["company_id", "employee_code"])


def _offline_upgrade() -> None:
    _create_workforce_tables()
    _add_workforce_columns()
    _create_workforce_indexes()
    op.execute("-- Offline SQL preview includes schema-only changes for workforce hierarchy.")
    op.execute("-- Backfill of assignment history and permission seeding run only during online migration execution.")


def upgrade() -> None:
    if context.is_offline_mode():
        _offline_upgrade()
        return

    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not _table_exists(inspector, "divisions"):
        op.create_table(
            "divisions",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(length=160), nullable=False),
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_divisions_company_name_deleted"),
            sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_divisions_company_code_deleted"),
        )
    if not _table_exists(inspector, "designations"):
        op.create_table(
            "designations",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(length=160), nullable=False),
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_designations_company_name_deleted"),
            sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_designations_company_code_deleted"),
        )
    if not _table_exists(inspector, "zones"):
        op.create_table(
            "zones",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(length=160), nullable=False),
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_zones_company_name_deleted"),
            sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_zones_company_code_deleted"),
        )
    if not _table_exists(inspector, "regions"):
        op.create_table(
            "regions",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("zone_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("zones.id", ondelete="SET NULL"), nullable=True),
            sa.Column("name", sa.String(length=160), nullable=False),
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("company_id", "name", "is_deleted", name="uq_regions_company_name_deleted"),
            sa.UniqueConstraint("company_id", "code", "is_deleted", name="uq_regions_company_code_deleted"),
        )
    if not _table_exists(inspector, "employee_manager_assignments"):
        op.create_table(
            "employee_manager_assignments",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("manager_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
            sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
            sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("assigned_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
    if not _table_exists(inspector, "employee_territory_assignments"):
        op.create_table(
            "employee_territory_assignments",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("territory_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("territories.id", ondelete="SET NULL"), nullable=True),
            sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
            sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
            sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("assigned_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )

    inspector = sa.inspect(bind)
    user_columns = {
        "employee_code": sa.Column("employee_code", sa.String(length=40), nullable=True),
        "designation_id": sa.Column("designation_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("designations.id", ondelete="SET NULL"), nullable=True),
        "division_id": sa.Column("division_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("divisions.id", ondelete="SET NULL"), nullable=True),
        "work_type": sa.Column("work_type", sa.String(length=40), nullable=True),
        "joining_date": sa.Column("joining_date", sa.Date(), nullable=True),
        "employment_status": sa.Column("employment_status", sa.String(length=40), nullable=True),
    }
    for name, column in user_columns.items():
        if not _column_exists(inspector, "users", name):
            op.add_column("users", column)

    territory_columns = {
        "zone_id": sa.Column("zone_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("zones.id", ondelete="SET NULL"), nullable=True),
        "region_id": sa.Column("region_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("regions.id", ondelete="SET NULL"), nullable=True),
    }
    for name, column in territory_columns.items():
        if not _column_exists(inspector, "territories", name):
            op.add_column("territories", column)

    inspector = sa.inspect(bind)
    for table_name, index_name, columns in [
        ("divisions", "ix_divisions_company_active", ["company_id", "is_active", "is_deleted"]),
        ("designations", "ix_designations_company_active", ["company_id", "is_active", "is_deleted"]),
        ("zones", "ix_zones_company_active", ["company_id", "is_active", "is_deleted"]),
        ("regions", "ix_regions_company_active", ["company_id", "is_active", "is_deleted"]),
        ("employee_manager_assignments", "ix_emp_manager_company_user_active", ["company_id", "user_id", "is_active"]),
        ("employee_manager_assignments", "ix_emp_manager_company_manager_active", ["company_id", "manager_id", "is_active"]),
        ("employee_territory_assignments", "ix_emp_territory_company_user_active", ["company_id", "user_id", "is_active"]),
        ("employee_territory_assignments", "ix_emp_territory_company_territory_active", ["company_id", "territory_id", "is_active"]),
        ("users", "ix_users_company_employee_code", ["company_id", "employee_code"]),
        ("employee_manager_assignments", "ix_emp_manager_effective_window", ["effective_from", "effective_to"]),
        ("employee_territory_assignments", "ix_emp_territory_effective_window", ["effective_from", "effective_to"]),
    ]:
        if index_name not in _index_names(inspector, table_name):
            op.create_index(index_name, table_name, columns, unique=False)

    existing_constraints = {item["name"] for item in inspector.get_unique_constraints("users")}
    if "uq_users_company_employee_code" not in existing_constraints:
        op.create_unique_constraint("uq_users_company_employee_code", "users", ["company_id", "employee_code"])

    users_table = sa.table(
        "users",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("company_id", postgresql.UUID(as_uuid=True)),
        sa.column("manager_id", postgresql.UUID(as_uuid=True)),
        sa.column("territory_id", postgresql.UUID(as_uuid=True)),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
        sa.column("is_deleted", sa.Boolean()),
    )
    manager_assignments = sa.table(
        "employee_manager_assignments",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("company_id", postgresql.UUID(as_uuid=True)),
        sa.column("user_id", postgresql.UUID(as_uuid=True)),
        sa.column("manager_id", postgresql.UUID(as_uuid=True)),
        sa.column("effective_from", sa.DateTime(timezone=True)),
        sa.column("effective_to", sa.DateTime(timezone=True)),
        sa.column("is_primary", sa.Boolean()),
        sa.column("is_active", sa.Boolean()),
        sa.column("assigned_by", postgresql.UUID(as_uuid=True)),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    territory_assignments = sa.table(
        "employee_territory_assignments",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("company_id", postgresql.UUID(as_uuid=True)),
        sa.column("user_id", postgresql.UUID(as_uuid=True)),
        sa.column("territory_id", postgresql.UUID(as_uuid=True)),
        sa.column("effective_from", sa.DateTime(timezone=True)),
        sa.column("effective_to", sa.DateTime(timezone=True)),
        sa.column("is_primary", sa.Boolean()),
        sa.column("is_active", sa.Boolean()),
        sa.column("assigned_by", postgresql.UUID(as_uuid=True)),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )

    existing_manager_pairs = {
        (row.user_id, row.manager_id)
        for row in bind.execute(
            sa.select(manager_assignments.c.user_id, manager_assignments.c.manager_id).where(
                manager_assignments.c.is_primary.is_(True),
                manager_assignments.c.is_active.is_(True),
            )
        )
    }
    for row in bind.execute(
        sa.select(
            users_table.c.id,
            users_table.c.company_id,
            users_table.c.manager_id,
            users_table.c.created_at,
            users_table.c.updated_at,
        ).where(users_table.c.manager_id.is_not(None), users_table.c.is_deleted.is_(False))
    ):
        pair = (row.id, row.manager_id)
        if pair in existing_manager_pairs:
            continue
        timestamp = row.created_at or row.updated_at
        bind.execute(
            manager_assignments.insert().values(
                id=uuid.uuid4(),
                company_id=row.company_id,
                user_id=row.id,
                manager_id=row.manager_id,
                effective_from=timestamp,
                effective_to=None,
                is_primary=True,
                is_active=True,
                assigned_by=row.manager_id,
                created_at=timestamp,
                updated_at=timestamp,
            )
        )

    existing_territory_pairs = {
        (row.user_id, row.territory_id)
        for row in bind.execute(
            sa.select(territory_assignments.c.user_id, territory_assignments.c.territory_id).where(
                territory_assignments.c.is_primary.is_(True),
                territory_assignments.c.is_active.is_(True),
            )
        )
    }
    for row in bind.execute(
        sa.select(
            users_table.c.id,
            users_table.c.company_id,
            users_table.c.territory_id,
            users_table.c.created_at,
            users_table.c.updated_at,
        ).where(users_table.c.territory_id.is_not(None), users_table.c.is_deleted.is_(False))
    ):
        pair = (row.id, row.territory_id)
        if pair in existing_territory_pairs:
            continue
        timestamp = row.created_at or row.updated_at
        bind.execute(
            territory_assignments.insert().values(
                id=uuid.uuid4(),
                company_id=row.company_id,
                user_id=row.id,
                territory_id=row.territory_id,
                effective_from=timestamp,
                effective_to=None,
                is_primary=True,
                is_active=True,
                assigned_by=None,
                created_at=timestamp,
                updated_at=timestamp,
            )
        )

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
    )
    role_permissions_table = sa.table(
        "role_permissions",
        sa.column("role_id", postgresql.UUID(as_uuid=True)),
        sa.column("permission_id", postgresql.UUID(as_uuid=True)),
    )

    existing_permissions = {row.code: row.id for row in bind.execute(sa.select(permissions_table.c.code, permissions_table.c.id))}
    for code, description in WORKFORCE_PERMISSIONS.items():
        if code not in existing_permissions:
            permission_id = uuid.uuid4()
            bind.execute(
                permissions_table.insert().values(
                    id=permission_id,
                    code=code,
                    description=description,
                    created_at=sa.func.now(),
                    updated_at=sa.func.now(),
                )
            )
            existing_permissions[code] = permission_id

    existing_role_permissions = {
        (row.role_id, row.permission_id)
        for row in bind.execute(sa.select(role_permissions_table.c.role_id, role_permissions_table.c.permission_id))
    }
    for role_id, role_code in bind.execute(sa.select(role_table.c.id, role_table.c.code)).all():
        assign_codes: list[str] = []
        if role_code in {"super_admin", "admin"}:
            assign_codes = list(WORKFORCE_PERMISSIONS.keys())
        elif role_code == "manager":
            assign_codes = ["workforce.view", "workforce.view_hierarchy"]
        for code in assign_codes:
            pair = (role_id, existing_permissions[code])
            if pair not in existing_role_permissions:
                bind.execute(role_permissions_table.insert().values(role_id=role_id, permission_id=existing_permissions[code]))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "uq_users_company_employee_code" in {item["name"] for item in inspector.get_unique_constraints("users")}:
        op.drop_constraint("uq_users_company_employee_code", "users", type_="unique")

    for table_name, index_name in [
        ("employee_territory_assignments", "ix_emp_territory_effective_window"),
        ("employee_manager_assignments", "ix_emp_manager_effective_window"),
        ("users", "ix_users_company_employee_code"),
        ("employee_territory_assignments", "ix_emp_territory_company_territory_active"),
        ("employee_territory_assignments", "ix_emp_territory_company_user_active"),
        ("employee_manager_assignments", "ix_emp_manager_company_manager_active"),
        ("employee_manager_assignments", "ix_emp_manager_company_user_active"),
        ("regions", "ix_regions_company_active"),
        ("zones", "ix_zones_company_active"),
        ("designations", "ix_designations_company_active"),
        ("divisions", "ix_divisions_company_active"),
    ]:
        if _table_exists(inspector, table_name) and index_name in _index_names(inspector, table_name):
            op.drop_index(index_name, table_name=table_name)

    inspector = sa.inspect(bind)
    for column_name in ["region_id", "zone_id"]:
        if _column_exists(inspector, "territories", column_name):
            op.drop_column("territories", column_name)

    inspector = sa.inspect(bind)
    for column_name in ["employment_status", "joining_date", "work_type", "division_id", "designation_id", "employee_code"]:
        if _column_exists(inspector, "users", column_name):
            op.drop_column("users", column_name)

    for table_name in ["employee_territory_assignments", "employee_manager_assignments", "regions", "zones", "designations", "divisions"]:
        if _table_exists(sa.inspect(bind), table_name):
            op.drop_table(table_name)

