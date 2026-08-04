import enum
import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.master import CompanyScoped


class LeaveRequestStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class LeaveType(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "leave_types"

    name: Mapped[str] = mapped_column(String(160), index=True)
    code: Mapped[str | None] = mapped_column(String(60), index=True)
    annual_quota_days: Mapped[int] = mapped_column(Integer, default=0)
    is_paid: Mapped[bool] = mapped_column(Boolean, default=True)

    __table_args__ = (UniqueConstraint("company_id", "name", "is_deleted", name="uq_leave_types_company_name_deleted"),)


class Holiday(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "holidays"

    name: Mapped[str] = mapped_column(String(160))
    holiday_date: Mapped[date] = mapped_column(Date, index=True)
    is_optional: Mapped[bool] = mapped_column(Boolean, default=False)
    # Nullable: a holiday with no territory applies company-wide.
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)

    __table_args__ = (
        UniqueConstraint("company_id", "holiday_date", "name", "is_deleted", name="uq_holidays_company_date_name_deleted"),
        Index("ix_holidays_company_date", "company_id", "holiday_date"),
    )


class LeaveRequest(UUIDMixin, TimestampMixin, Base):
    """A field-staff-initiated leave application, reviewed by the requester's direct manager
    or any admin. Approving one auto-marks Attendance as on_leave for every date in range
    (see leave_service.approve_leave_request) -- attendance rows carry this request's id so
    they can be traced back and cleanly reversed if the request is later cancelled."""

    __tablename__ = "leave_requests"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    leave_type_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("leave_types.id", ondelete="RESTRICT"), index=True)
    start_date: Mapped[date] = mapped_column(Date, index=True)
    end_date: Mapped[date] = mapped_column(Date)
    total_days: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default=LeaveRequestStatus.PENDING.value, index=True)
    reviewer_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    review_remarks: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Read-only display relationships -- resolved server-side so list/detail responses always
    # carry the right name regardless of how many users/leave-types exist (a client-side
    # "fetch a page of masters and .find() by id" lookup breaks past one page).
    user: Mapped["User"] = relationship("User", foreign_keys="LeaveRequest.user_id", viewonly=True, lazy="selectin")
    reviewer_user: Mapped["User | None"] = relationship("User", foreign_keys="LeaveRequest.reviewer_user_id", viewonly=True, lazy="selectin")
    leave_type: Mapped["LeaveType"] = relationship("LeaveType", viewonly=True, lazy="selectin")

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    @property
    def reviewer_name(self) -> str | None:
        return self.reviewer_user.name if self.reviewer_user else None

    @property
    def leave_type_name(self) -> str | None:
        return self.leave_type.name if self.leave_type else None

    __table_args__ = (
        Index("ix_leave_requests_company_user_status", "company_id", "user_id", "status"),
        Index("ix_leave_requests_company_status_start", "company_id", "status", "start_date"),
    )
