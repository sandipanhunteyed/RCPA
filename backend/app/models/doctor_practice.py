import enum
import uuid
from datetime import date, time
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, Index, Numeric, SmallInteger, String, Text, Time
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class PracticeLocationType(str, enum.Enum):
    HOSPITAL = "hospital"
    CLINIC = "clinic"
    NURSING_HOME = "nursing_home"
    DIAGNOSTIC_CENTRE = "diagnostic_centre"
    PERSONAL_CHAMBER = "personal_chamber"
    RETAILER_CHAMBER = "retailer_chamber"
    OTHER = "other"


class ScheduleFrequency(str, enum.Enum):
    WEEKLY = "weekly"
    BIWEEKLY = "biweekly"
    MONTHLY = "monthly"
    BY_APPOINTMENT = "by_appointment"


class DoctorPracticeLocation(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "doctor_practice_locations"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="CASCADE"), index=True)
    location_type: Mapped[str] = mapped_column(String(40), default=PracticeLocationType.CLINIC.value, index=True)
    hospital_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("hospitals.id", ondelete="SET NULL"), index=True)
    retailer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailers.id", ondelete="SET NULL"), index=True)
    clinic_name: Mapped[str | None] = mapped_column(String(180))
    address: Mapped[str | None] = mapped_column(Text)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    pincode: Mapped[str | None] = mapped_column(String(6), index=True)
    city: Mapped[str | None] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(120))
    state: Mapped[str | None] = mapped_column(String(120))
    contact_number: Mapped[str | None] = mapped_column(String(32))
    appointment_required: Mapped[bool] = mapped_column(Boolean, default=False)
    consultation_fee: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)

    schedules: Mapped[list["DoctorPracticeSchedule"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="DoctorPracticeSchedule.day_of_week"
    )

    __table_args__ = (
        Index("ix_doctor_practice_locations_company_doctor_active", "company_id", "doctor_id", "is_active", "is_deleted"),
        Index("ix_doctor_practice_locations_company_territory", "company_id", "territory_id"),
    )


class DoctorPracticeSchedule(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "doctor_practice_schedules"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    practice_location_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctor_practice_locations.id", ondelete="CASCADE"), index=True)
    day_of_week: Mapped[int] = mapped_column(SmallInteger)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    valid_from: Mapped[date | None] = mapped_column(Date)
    valid_to: Mapped[date | None] = mapped_column(Date)
    frequency: Mapped[str] = mapped_column(String(20), default=ScheduleFrequency.WEEKLY.value)
    appointment_notes: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)

    __table_args__ = (
        CheckConstraint("day_of_week >= 0 AND day_of_week <= 6", name="ck_doctor_practice_schedules_day_of_week"),
        CheckConstraint("end_time > start_time", name="ck_doctor_practice_schedules_time_range"),
        Index("ix_doctor_practice_schedules_company_location_active", "company_id", "practice_location_id", "is_active", "is_deleted"),
        Index("ix_doctor_practice_schedules_location_day", "practice_location_id", "day_of_week"),
    )
