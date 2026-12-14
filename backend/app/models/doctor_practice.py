import enum
import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Numeric, SmallInteger, String, Text, Time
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

    # GPS foundation (Location Intelligence phase). Mirrors Retailer's GPS field naming/types
    # (models/master.py) so both entities share one vocabulary -- see geo_service.py for the
    # shared validators. Unlike Retailer, these are directly editable via the normal Practice
    # Location create/update payload (no separate approval workflow exists for this entity).
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    location_accuracy_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    location_source: Mapped[str | None] = mapped_column(String(20))
    location_captured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    location_captured_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    location_verification_status: Mapped[str | None] = mapped_column(String(20), default="unverified")
    location_reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    location_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    location_review_notes: Mapped[str | None] = mapped_column(Text)
    geofence_radius_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))

    schedules: Mapped[list["DoctorPracticeSchedule"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="DoctorPracticeSchedule.day_of_week"
    )

    __table_args__ = (
        Index("ix_doctor_practice_locations_company_doctor_active", "company_id", "doctor_id", "is_active", "is_deleted"),
        Index("ix_doctor_practice_locations_company_territory", "company_id", "territory_id"),
        # Bounding-box pre-filter index for nearby search (see geo_service.bounding_box) --
        # the closest available substitute for a PostGIS GiST index in this environment.
        Index("ix_doctor_practice_locations_company_lat_lon", "company_id", "latitude", "longitude"),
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
