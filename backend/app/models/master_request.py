import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class MasterRequestType(str, enum.Enum):
    DOCTOR = "doctor"
    RETAILER = "retailer"
    HOSPITAL = "hospital"
    COMPETITOR = "competitor"
    TERRITORY = "territory"
    RETAILER_LOCATION_UPDATE = "retailer_location_update"
    BEAT = "beat"
    PRACTICE_LOCATION = "practice_location"


class MasterRequestStatus(str, enum.Enum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    UNDER_REVIEW = "under_review"
    RETURNED = "returned"
    APPROVED = "approved"
    REJECTED = "rejected"
    MERGED = "merged"
    CANCELLED = "cancelled"


class MasterRequest(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "master_requests"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    requester_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    reviewer_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    master_type: Mapped[MasterRequestType] = mapped_column(String(40), index=True)
    status: Mapped[MasterRequestStatus] = mapped_column(String(40), default=MasterRequestStatus.DRAFT.value, index=True)
    requested_name: Mapped[str] = mapped_column(String(180), index=True)
    normalized_name: Mapped[str] = mapped_column(String(180), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    duplicate_snapshot: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    request_metadata: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    created_master_type: Mapped[str | None] = mapped_column(String(80))
    created_master_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    requester = relationship("User", foreign_keys=[requester_user_id], lazy="selectin")
    reviewer = relationship("User", foreign_keys=[reviewer_user_id], lazy="selectin")
    values = relationship(
        "MasterRequestValue",
        back_populates="master_request",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="MasterRequestValue.sort_order",
    )
    comments = relationship(
        "MasterRequestComment",
        back_populates="master_request",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="MasterRequestComment.created_at",
    )
    links = relationship(
        "MasterRequestLink",
        back_populates="master_request",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="MasterRequestLink.created_at",
    )

    __table_args__ = (
        Index("ix_master_requests_company_created", "company_id", "created_at"),
        Index("ix_master_requests_company_status_created", "company_id", "status", "created_at"),
        Index("ix_master_requests_company_type_status", "company_id", "master_type", "status"),
        Index("ix_master_requests_requester_created", "requester_user_id", "created_at"),
    )


class MasterRequestValue(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "master_request_values"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    master_request_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("master_requests.id", ondelete="CASCADE"), index=True)
    field_key: Mapped[str] = mapped_column(String(120))
    field_label: Mapped[str | None] = mapped_column(String(180))
    value_text: Mapped[str | None] = mapped_column(Text)
    value_json: Mapped[dict | list | None] = mapped_column(JSONB)
    sort_order: Mapped[int] = mapped_column(default=0)

    master_request = relationship("MasterRequest", back_populates="values", lazy="selectin")

    __table_args__ = (
        UniqueConstraint("master_request_id", "field_key", name="uq_master_request_values_request_field"),
        Index("ix_master_request_values_request_sort", "master_request_id", "sort_order"),
    )


class MasterRequestComment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "master_request_comments"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    master_request_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("master_requests.id", ondelete="CASCADE"), index=True)
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    body: Mapped[str] = mapped_column(Text)
    is_internal: Mapped[bool] = mapped_column(Boolean, default=False)
    status_marker: Mapped[str | None] = mapped_column(String(40), index=True)

    master_request = relationship("MasterRequest", back_populates="comments", lazy="selectin")
    author = relationship("User", lazy="selectin")

    __table_args__ = (Index("ix_master_request_comments_request_created", "master_request_id", "created_at"),)


class MasterRequestLink(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "master_request_links"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    master_request_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("master_requests.id", ondelete="CASCADE"), index=True)
    link_type: Mapped[str] = mapped_column(String(80), index=True)
    target_entity_type: Mapped[str] = mapped_column(String(80), index=True)
    target_entity_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    target_label: Mapped[str | None] = mapped_column(String(180))
    link_metadata: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)

    master_request = relationship("MasterRequest", back_populates="links", lazy="selectin")
    created_by = relationship("User", lazy="selectin")

    __table_args__ = (
        Index("ix_master_request_links_request_created", "master_request_id", "created_at"),
        Index("ix_master_request_links_target", "target_entity_type", "target_entity_id"),
    )
