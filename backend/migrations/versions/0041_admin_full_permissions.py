"""admin_full_permissions

Revision ID: 0041_admin_full_permissions
Revises: 0040_user_permission_overrides
Create Date: 2026-12-15
"""

import uuid
from alembic import op
import sqlalchemy as sa

revision = "0041_admin_full_permissions"
down_revision = "0040_user_permission_overrides"
branch_labels = None
depends_on = None

MODULES = [
    "dashboard", "users", "doctors", "retailers", "stockists", "products",
    "competitors", "territories", "beats", "attendance", "gps_tracking",
    "mtp", "stp", "doctor_visits", "chemist_visits", "rcpa", "dcr",
    "orders", "stock_statement", "mr_targets", "ta_expenses", "leave_requests",
    "reports", "analytics", "notifications", "settings",
]
ACTIONS = ["view", "create", "edit", "delete", "approve", "export"]


def upgrade() -> None:
    conn = op.get_bind()
    perm_ids: list[uuid.UUID] = []
    for mod in MODULES:
        for act in ACTIONS:
            code = f"{mod}.{act}"
            existing = conn.execute(sa.text("SELECT id FROM permissions WHERE code = :code"), {"code": code}).scalar()
            if existing:
                perm_ids.append(existing)
            else:
                pid = uuid.uuid4()
                conn.execute(
                    sa.text(
                        "INSERT INTO permissions (id, code, description, created_at, updated_at) "
                        "VALUES (:id, :code, :desc, now(), now())"
                    ),
                    {"id": pid, "code": code, "desc": code.replace(".", " ").replace("_", " ").title()},
                )
                perm_ids.append(pid)

    admin_roles = conn.execute(
        sa.text("SELECT id FROM roles WHERE code IN ('admin', 'super_admin') AND is_deleted = false")
    ).scalars().all()
    for role_id in admin_roles:
        for pid in perm_ids:
            exists = conn.execute(
                sa.text("SELECT 1 FROM role_permissions WHERE role_id = :rid AND permission_id = :pid"),
                {"rid": role_id, "pid": pid},
            ).scalar()
            if not exists:
                conn.execute(
                    sa.text("INSERT INTO role_permissions (role_id, permission_id) VALUES (:rid, :pid)"),
                    {"rid": role_id, "pid": pid},
                )


def downgrade() -> None:
    # Non-destructive: keep seeded permissions intact
    pass
