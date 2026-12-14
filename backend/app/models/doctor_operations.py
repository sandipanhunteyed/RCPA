import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class DoctorCamp(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "doctor_camps"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctors.id", ondelete="SET NULL"), index=True)
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)

    camp_date: Mapped[date] = mapped_column(Date, index=True)
    doctor_name: Mapped[str] = mapped_column(String(180))
    venue: Mapped[str] = mapped_column(String(240))
    start_time: Mapped[str] = mapped_column(String(16))
    end_time: Mapped[str] = mapped_column(String(16))
    patients_attended: Mapped[int] = mapped_column(Integer, default=0)
    prescriptions_generated: Mapped[int] = mapped_column(Integer, default=0)
    business_generated_pts: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    pob_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    notes: Mapped[str | None] = mapped_column(Text)

    doctor: Mapped["Doctor | None"] = relationship("Doctor", viewonly=True, lazy="selectin")
    created_by_user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")

    @property
    def created_by_name(self) -> str | None:
        return self.created_by_user.name if self.created_by_user else None

    __table_args__ = (
        Index("ix_doctor_camps_company_date", "company_id", "camp_date"),
    )


class DoctorCall(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "doctor_calls"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    practice_location_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), index=True
    )

    call_date: Mapped[date] = mapped_column(Date, index=True)
    call_type: Mapped[str] = mapped_column(String(30), default="in_person")
    products_discussed: Mapped[str | None] = mapped_column(Text)
    samples_given: Mapped[str | None] = mapped_column(Text)
    pob_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    next_follow_up_date: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)

    doctor: Mapped["Doctor"] = relationship("Doctor", viewonly=True, lazy="selectin")
    user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")

    @property
    def doctor_name(self) -> str | None:
        return self.doctor.name if self.doctor else None

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    __table_args__ = (
        Index("ix_doctor_calls_company_doctor_date", "company_id", "doctor_id", "call_date"),
    )


class DoctorBrf(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "doctor_brfs"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)

    brf_date: Mapped[date] = mapped_column(Date, index=True)
    purpose: Mapped[str] = mapped_column(String(200))
    requested_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    expected_business: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    actual_business: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    remarks: Mapped[str | None] = mapped_column(Text)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    doctor: Mapped["Doctor"] = relationship("Doctor", viewonly=True, lazy="selectin")
    user: Mapped["User"] = relationship("User", foreign_keys="DoctorBrf.user_id", viewonly=True, lazy="selectin")

    @property
    def doctor_name(self) -> str | None:
        return self.doctor.name if self.doctor else None

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    __table_args__ = (
        Index("ix_doctor_brfs_company_status_date", "company_id", "status", "brf_date"),
    )
