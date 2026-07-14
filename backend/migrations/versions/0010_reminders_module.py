"""add reminders module

Revision ID: 0010_reminders_module
Revises: 0009_phase_b3
Create Date: 2026-07-14 12:00:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0010_reminders_module"
down_revision = "0009_phase_b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "reminders",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="general"),
        sa.Column("priority", sa.String(length=20), nullable=False, server_default="normal"),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("timezone", sa.String(length=80), nullable=False, server_default="Asia/Kolkata"),
        sa.Column("recurrence_rule", sa.String(length=255), nullable=True),
        sa.Column("recurrence_end_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("requires_acknowledgement", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("action_url", sa.String(length=255), nullable=True),
        sa.Column("delivery_channels", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reminders")),
    )
    op.create_index("ix_reminders_company_status_due", "reminders", ["company_id", "status", "due_at"], unique=False)
    op.create_index(op.f("ix_reminders_title"), "reminders", ["title"], unique=False)
    op.create_index(op.f("ix_reminders_category"), "reminders", ["category"], unique=False)
    op.create_index(op.f("ix_reminders_priority"), "reminders", ["priority"], unique=False)
    op.create_index(op.f("ix_reminders_due_at"), "reminders", ["due_at"], unique=False)
    op.create_index(op.f("ix_reminders_status"), "reminders", ["status"], unique=False)
    op.create_index(op.f("ix_reminders_is_deleted"), "reminders", ["is_deleted"], unique=False)
    op.create_index(op.f("ix_reminders_company_id"), "reminders", ["company_id"], unique=False)
    op.create_index(op.f("ix_reminders_created_by_user_id"), "reminders", ["created_by_user_id"], unique=False)

    op.create_table(
        "reminder_assignments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reminder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("assignment_type", sa.String(length=20), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("role_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("territory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["reminder_id"], ["reminders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["territory_id"], ["territories.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reminder_assignments")),
    )
    op.create_index("ix_reminder_assignments_reminder_type", "reminder_assignments", ["reminder_id", "assignment_type"], unique=False)
    op.create_index(op.f("ix_reminder_assignments_assignment_type"), "reminder_assignments", ["assignment_type"], unique=False)
    op.create_index(op.f("ix_reminder_assignments_role_id"), "reminder_assignments", ["role_id"], unique=False)
    op.create_index(op.f("ix_reminder_assignments_territory_id"), "reminder_assignments", ["territory_id"], unique=False)
    op.create_index(op.f("ix_reminder_assignments_user_id"), "reminder_assignments", ["user_id"], unique=False)
    op.create_index(op.f("ix_reminder_assignments_reminder_id"), "reminder_assignments", ["reminder_id"], unique=False)

    op.create_table(
        "reminder_recipients",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reminder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("delivery_status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_notification_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["last_notification_id"], ["notifications.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["reminder_id"], ["reminders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reminder_recipients")),
    )
    op.create_index("ix_reminder_recipients_user_status", "reminder_recipients", ["user_id", "delivery_status"], unique=False)
    op.create_index(op.f("ix_reminder_recipients_delivery_status"), "reminder_recipients", ["delivery_status"], unique=False)
    op.create_index(op.f("ix_reminder_recipients_last_notification_id"), "reminder_recipients", ["last_notification_id"], unique=False)
    op.create_index(op.f("ix_reminder_recipients_reminder_id"), "reminder_recipients", ["reminder_id"], unique=False)
    op.create_index(op.f("ix_reminder_recipients_user_id"), "reminder_recipients", ["user_id"], unique=False)

    op.create_table(
        "reminder_delivery_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reminder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("recipient_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notification_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["notification_id"], ["notifications.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reminder_id"], ["reminders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reminder_delivery_logs")),
    )
    op.create_index("ix_reminder_delivery_logs_status_scheduled", "reminder_delivery_logs", ["status", "scheduled_for"], unique=False)
    op.create_index(op.f("ix_reminder_delivery_logs_notification_id"), "reminder_delivery_logs", ["notification_id"], unique=False)
    op.create_index(op.f("ix_reminder_delivery_logs_recipient_user_id"), "reminder_delivery_logs", ["recipient_user_id"], unique=False)
    op.create_index(op.f("ix_reminder_delivery_logs_reminder_id"), "reminder_delivery_logs", ["reminder_id"], unique=False)
    op.create_index(op.f("ix_reminder_delivery_logs_scheduled_for"), "reminder_delivery_logs", ["scheduled_for"], unique=False)
    op.create_index(op.f("ix_reminder_delivery_logs_status"), "reminder_delivery_logs", ["status"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_reminder_delivery_logs_status"), table_name="reminder_delivery_logs")
    op.drop_index(op.f("ix_reminder_delivery_logs_scheduled_for"), table_name="reminder_delivery_logs")
    op.drop_index(op.f("ix_reminder_delivery_logs_reminder_id"), table_name="reminder_delivery_logs")
    op.drop_index(op.f("ix_reminder_delivery_logs_recipient_user_id"), table_name="reminder_delivery_logs")
    op.drop_index(op.f("ix_reminder_delivery_logs_notification_id"), table_name="reminder_delivery_logs")
    op.drop_index("ix_reminder_delivery_logs_status_scheduled", table_name="reminder_delivery_logs")
    op.drop_table("reminder_delivery_logs")

    op.drop_index(op.f("ix_reminder_recipients_user_id"), table_name="reminder_recipients")
    op.drop_index(op.f("ix_reminder_recipients_reminder_id"), table_name="reminder_recipients")
    op.drop_index(op.f("ix_reminder_recipients_last_notification_id"), table_name="reminder_recipients")
    op.drop_index(op.f("ix_reminder_recipients_delivery_status"), table_name="reminder_recipients")
    op.drop_index("ix_reminder_recipients_user_status", table_name="reminder_recipients")
    op.drop_table("reminder_recipients")

    op.drop_index(op.f("ix_reminder_assignments_reminder_id"), table_name="reminder_assignments")
    op.drop_index(op.f("ix_reminder_assignments_user_id"), table_name="reminder_assignments")
    op.drop_index(op.f("ix_reminder_assignments_territory_id"), table_name="reminder_assignments")
    op.drop_index(op.f("ix_reminder_assignments_role_id"), table_name="reminder_assignments")
    op.drop_index(op.f("ix_reminder_assignments_assignment_type"), table_name="reminder_assignments")
    op.drop_index("ix_reminder_assignments_reminder_type", table_name="reminder_assignments")
    op.drop_table("reminder_assignments")

    op.drop_index(op.f("ix_reminders_created_by_user_id"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_company_id"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_is_deleted"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_status"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_due_at"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_priority"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_category"), table_name="reminders")
    op.drop_index(op.f("ix_reminders_title"), table_name="reminders")
    op.drop_index("ix_reminders_company_status_due", table_name="reminders")
    op.drop_table("reminders")
