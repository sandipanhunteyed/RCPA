"""master request engine

Revision ID: 0017_master_request_engine
Revises: 0016_master_relationship_fields
Create Date: 2026-07-17
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0017_master_request_engine"
down_revision = "0016_master_relationship_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "master_requests",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("requester_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("reviewer_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("master_type", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False, server_default="draft"),
        sa.Column("requested_name", sa.String(length=180), nullable=False),
        sa.Column("normalized_name", sa.String(length=180), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("duplicate_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("request_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_master_type", sa.String(length=80), nullable=True),
        sa.Column("created_master_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_master_requests")),
    )
    op.create_index("ix_master_requests_company_id", "master_requests", ["company_id"])
    op.create_index("ix_master_requests_requester_user_id", "master_requests", ["requester_user_id"])
    op.create_index("ix_master_requests_reviewer_user_id", "master_requests", ["reviewer_user_id"])
    op.create_index("ix_master_requests_master_type", "master_requests", ["master_type"])
    op.create_index("ix_master_requests_status", "master_requests", ["status"])
    op.create_index("ix_master_requests_created_master_id", "master_requests", ["created_master_id"])
    op.create_index("ix_master_requests_company_created", "master_requests", ["company_id", "created_at"])
    op.create_index("ix_master_requests_company_status_created", "master_requests", ["company_id", "status", "created_at"])
    op.create_index("ix_master_requests_company_type_status", "master_requests", ["company_id", "master_type", "status"])
    op.create_index("ix_master_requests_requester_created", "master_requests", ["requester_user_id", "created_at"])

    op.create_table(
        "master_request_values",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("master_request_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("master_requests.id", ondelete="CASCADE"), nullable=False),
        sa.Column("field_key", sa.String(length=120), nullable=False),
        sa.Column("field_label", sa.String(length=180), nullable=True),
        sa.Column("value_text", sa.Text(), nullable=True),
        sa.Column("value_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_master_request_values")),
        sa.UniqueConstraint("master_request_id", "field_key", name="uq_master_request_values_request_field"),
    )
    op.create_index("ix_master_request_values_company_id", "master_request_values", ["company_id"])
    op.create_index("ix_master_request_values_master_request_id", "master_request_values", ["master_request_id"])
    op.create_index("ix_master_request_values_request_sort", "master_request_values", ["master_request_id", "sort_order"])

    op.create_table(
        "master_request_comments",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("master_request_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("master_requests.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_internal", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("status_marker", sa.String(length=40), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_master_request_comments")),
    )
    op.create_index("ix_master_request_comments_company_id", "master_request_comments", ["company_id"])
    op.create_index("ix_master_request_comments_master_request_id", "master_request_comments", ["master_request_id"])
    op.create_index("ix_master_request_comments_author_user_id", "master_request_comments", ["author_user_id"])
    op.create_index("ix_master_request_comments_status_marker", "master_request_comments", ["status_marker"])
    op.create_index("ix_master_request_comments_request_created", "master_request_comments", ["master_request_id", "created_at"])

    op.create_table(
        "master_request_links",
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("master_request_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("master_requests.id", ondelete="CASCADE"), nullable=False),
        sa.Column("link_type", sa.String(length=80), nullable=False),
        sa.Column("target_entity_type", sa.String(length=80), nullable=False),
        sa.Column("target_entity_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("target_label", sa.String(length=180), nullable=True),
        sa.Column("link_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_by_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_master_request_links")),
    )
    op.create_index("ix_master_request_links_company_id", "master_request_links", ["company_id"])
    op.create_index("ix_master_request_links_master_request_id", "master_request_links", ["master_request_id"])
    op.create_index("ix_master_request_links_link_type", "master_request_links", ["link_type"])
    op.create_index("ix_master_request_links_target_entity_type", "master_request_links", ["target_entity_type"])
    op.create_index("ix_master_request_links_target_entity_id", "master_request_links", ["target_entity_id"])
    op.create_index("ix_master_request_links_created_by_user_id", "master_request_links", ["created_by_user_id"])
    op.create_index("ix_master_request_links_request_created", "master_request_links", ["master_request_id", "created_at"])
    op.create_index("ix_master_request_links_target", "master_request_links", ["target_entity_type", "target_entity_id"])


def downgrade() -> None:
    op.drop_index("ix_master_request_links_target", table_name="master_request_links")
    op.drop_index("ix_master_request_links_request_created", table_name="master_request_links")
    op.drop_index("ix_master_request_links_created_by_user_id", table_name="master_request_links")
    op.drop_index("ix_master_request_links_target_entity_id", table_name="master_request_links")
    op.drop_index("ix_master_request_links_target_entity_type", table_name="master_request_links")
    op.drop_index("ix_master_request_links_link_type", table_name="master_request_links")
    op.drop_index("ix_master_request_links_master_request_id", table_name="master_request_links")
    op.drop_index("ix_master_request_links_company_id", table_name="master_request_links")
    op.drop_table("master_request_links")

    op.drop_index("ix_master_request_comments_request_created", table_name="master_request_comments")
    op.drop_index("ix_master_request_comments_status_marker", table_name="master_request_comments")
    op.drop_index("ix_master_request_comments_author_user_id", table_name="master_request_comments")
    op.drop_index("ix_master_request_comments_master_request_id", table_name="master_request_comments")
    op.drop_index("ix_master_request_comments_company_id", table_name="master_request_comments")
    op.drop_table("master_request_comments")

    op.drop_index("ix_master_request_values_request_sort", table_name="master_request_values")
    op.drop_index("ix_master_request_values_master_request_id", table_name="master_request_values")
    op.drop_index("ix_master_request_values_company_id", table_name="master_request_values")
    op.drop_table("master_request_values")

    op.drop_index("ix_master_requests_requester_created", table_name="master_requests")
    op.drop_index("ix_master_requests_company_type_status", table_name="master_requests")
    op.drop_index("ix_master_requests_company_status_created", table_name="master_requests")
    op.drop_index("ix_master_requests_company_created", table_name="master_requests")
    op.drop_index("ix_master_requests_created_master_id", table_name="master_requests")
    op.drop_index("ix_master_requests_status", table_name="master_requests")
    op.drop_index("ix_master_requests_master_type", table_name="master_requests")
    op.drop_index("ix_master_requests_reviewer_user_id", table_name="master_requests")
    op.drop_index("ix_master_requests_requester_user_id", table_name="master_requests")
    op.drop_index("ix_master_requests_company_id", table_name="master_requests")
    op.drop_table("master_requests")
