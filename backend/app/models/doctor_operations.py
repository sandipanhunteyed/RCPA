import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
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
    client_uuid: Mapped[str | None] = mapped_column(String(80))
    prescription_items: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    check_in_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_in_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)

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
    be_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    jr_abm_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    sr_abm_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    speciality: Mapped[str | None] = mapped_column(String(120))
    doctor_phone: Mapped[str | None] = mapped_column(String(40))
    brf_month: Mapped[str | None] = mapped_column(String(7), index=True)
    period_label: Mapped[str | None] = mapped_column(String(60))
    business_potential: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    last_month_support: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    current_support: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    increment_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    achievement_pct: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=Decimal("0.00"))
    approval_comments: Mapped[str | None] = mapped_column(Text)
    resubmission_count: Mapped[int] = mapped_column(Integer, default=0)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)

    doctor: Mapped["Doctor"] = relationship("Doctor", viewonly=True, lazy="selectin")
    user: Mapped["User"] = relationship("User", foreign_keys="DoctorBrf.user_id", viewonly=True, lazy="selectin")
    chemists: Mapped[list["DoctorBrfChemist"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="DoctorBrfChemist.chemist_index"
    )
    items: Mapped[list["DoctorBrfItem"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="DoctorBrfItem.product_name"
    )
    history: Mapped[list["DoctorBrfHistory"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="DoctorBrfHistory.created_at"
    )

    @property
    def doctor_name(self) -> str | None:
        return self.doctor.name if self.doctor else None

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    __table_args__ = (
        Index("ix_doctor_brfs_company_status_date", "company_id", "status", "brf_date"),
    )


class DoctorBrfChemist(UUIDMixin, Base):
    __tablename__ = "doctor_brf_chemists"

    brf_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctor_brfs.id", ondelete="CASCADE"), index=True)
    chemist_index: Mapped[int] = mapped_column(Integer)
    retailer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailers.id", ondelete="SET NULL"))
    chemist_name: Mapped[str] = mapped_column(String(180))
    place_area: Mapped[str | None] = mapped_column(String(180))
    contact_person: Mapped[str | None] = mapped_column(String(120))
    mobile_no: Mapped[str | None] = mapped_column(String(40))
    stockist_name: Mapped[str | None] = mapped_column(String(180))
    patients_served_per_month: Mapped[str | None] = mapped_column(String(120))


class DoctorBrfItem(UUIDMixin, Base):
    __tablename__ = "doctor_brf_items"

    brf_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctor_brfs.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    product_name: Mapped[str] = mapped_column(String(180))
    pts_snapshot: Mapped[Decimal] = mapped_column(Numeric(14, 4), default=Decimal("0.0000"))
    chemist_quantities: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    total_qty: Mapped[int] = mapped_column(Integer, default=0)
    total_pts_value: Mapped[Decimal] = mapped_column(Numeric(14, 4), default=Decimal("0.0000"))


class DoctorBrfHistory(UUIDMixin, Base):
    __tablename__ = "doctor_brf_history"

    brf_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctor_brfs.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(40))
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    comments: Mapped[str | None] = mapped_column(Text)
    snapshot_total_pts: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
