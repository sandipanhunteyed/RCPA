import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class AttendanceStatus(str, enum.Enum):
    PRESENT = "present"
    ABSENT = "absent"
    HALF_DAY = "half_day"
    ON_LEAVE = "on_leave"


class Attendance(UUIDMixin, TimestampMixin, Base):
    """One row per user per calendar day. Created on first punch-in of the day, or by an
    admin/manager override (mark_attendance) -- never fabricated by a background job, so a
    missing row for a given user/date genuinely means no attendance signal exists yet."""

    __tablename__ = "attendance_records"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    attendance_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), default=AttendanceStatus.PRESENT.value, index=True)

    punch_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    punch_in_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    punch_in_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    punch_in_accuracy_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    punch_in_location_source: Mapped[str | None] = mapped_column(String(20))
    punch_in_permission_state: Mapped[str | None] = mapped_column(String(20))
    punch_in_device_imei: Mapped[str | None] = mapped_column(String(80))

    punch_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    punch_out_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    punch_out_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    punch_out_accuracy_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    punch_out_location_source: Mapped[str | None] = mapped_column(String(20))
    punch_out_permission_state: Mapped[str | None] = mapped_column(String(20))
    punch_out_device_imei: Mapped[str | None] = mapped_column(String(80))

    total_hours: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    is_late: Mapped[bool] = mapped_column(Boolean, default=False)
    lock_overridden: Mapped[bool] = mapped_column(Boolean, default=False)
    remarks: Mapped[str | None] = mapped_column(Text)
    marked_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    leave_request_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("leave_requests.id", ondelete="SET NULL"), index=True)

    # Read-only display relationships -- resolved server-side so the admin attendance list
    # always shows the right employee name regardless of how many users the company has (a
    # client-side "fetch a page of users and .find() by id" lookup breaks past one page).
    user: Mapped["User"] = relationship("User", foreign_keys="Attendance.user_id", viewonly=True, lazy="selectin")
    marked_by_user: Mapped["User | None"] = relationship("User", foreign_keys="Attendance.marked_by_user_id", viewonly=True, lazy="selectin")

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    @property
    def marked_by_name(self) -> str | None:
        return self.marked_by_user.name if self.marked_by_user else None

    __table_args__ = (
        UniqueConstraint("company_id", "user_id", "attendance_date", name="uq_attendance_company_user_date"),
        Index("ix_attendance_company_user_date", "company_id", "user_id", "attendance_date"),
        Index("ix_attendance_company_date_status", "company_id", "attendance_date", "status"),
    )
