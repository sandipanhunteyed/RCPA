"""add reminder delivery preferences and uniqueness constraints

Revision ID: 0011_reminder_delivery_phase
Revises: 0010_reminders_module
Create Date: 2026-07-14 15:30:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0011_reminder_delivery_phase"
down_revision = "0010_reminders_module"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "notification_preferences",
        sa.Column("reminders", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_unique_constraint(
        "uq_reminder_recipients_reminder_user",
        "reminder_recipients",
        ["reminder_id", "user_id"],
    )
    op.create_unique_constraint(
        "uq_reminder_delivery_logs_occurrence",
        "reminder_delivery_logs",
        ["reminder_id", "recipient_user_id", "scheduled_for"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_reminder_delivery_logs_occurrence", "reminder_delivery_logs", type_="unique")
    op.drop_constraint("uq_reminder_recipients_reminder_user", "reminder_recipients", type_="unique")
    op.drop_column("notification_preferences", "reminders")
