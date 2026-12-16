import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class DoctorVisit(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "doctor_visits"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    visit_reference: Mapped[str] = mapped_column(String(60), index=True)
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="RESTRICT"), index=True)
    practice_location_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"))
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"))
    mr_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    visit_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    check_in_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_in_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_out_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_out_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    products_detailed: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    samples_given: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    gifts_given: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    pob_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    next_follow_up_date: Mapped[date | None] = mapped_column(Date)
    remarks: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    attachments: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    template_version_id: Mapped[uuid.UUID | None] = mapped_column()
    template_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)

    doctor: Mapped["Doctor"] = relationship("Doctor", viewonly=True, lazy="selectin")
    territory: Mapped["Territory | None"] = relationship("Territory", viewonly=True, lazy="selectin")
    beat: Mapped["Beat | None"] = relationship("Beat", viewonly=True, lazy="selectin")
    mr_user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")

    @property
    def doctor_name(self) -> str | None:
        return self.doctor.name if self.doctor else None

    @property
    def territory_name(self) -> str | None:
        return (self.territory.area or self.territory.name) if self.territory else None

    @property
    def beat_name(self) -> str | None:
        return self.beat.name if self.beat else None

    @property
    def mr_name(self) -> str | None:
        return self.mr_user.name if self.mr_user else None

    __table_args__ = (
        Index("ix_doctor_visits_company_date", "company_id", "visit_date"),
    )


class StockistVisit(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "stockist_visits"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    visit_reference: Mapped[str] = mapped_column(String(60), index=True)
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    stockist_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailers.id", ondelete="RESTRICT"), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"))
    mr_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    visit_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    check_in_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_in_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_out_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_out_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    primary_order_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    payment_collected: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    outstanding_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    stock_checked: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    remarks: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    attachments: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    template_version_id: Mapped[uuid.UUID | None] = mapped_column()
    template_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)

    stockist: Mapped["Retailer"] = relationship("Retailer", viewonly=True, lazy="selectin")
    territory: Mapped["Territory | None"] = relationship("Territory", viewonly=True, lazy="selectin")
    beat: Mapped["Beat | None"] = relationship("Beat", viewonly=True, lazy="selectin")
    mr_user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")

    @property
    def stockist_name(self) -> str | None:
        return self.stockist.name if self.stockist else None

    @property
    def territory_name(self) -> str | None:
        return (self.territory.area or self.territory.name) if self.territory else None

    @property
    def beat_name(self) -> str | None:
        return self.beat.name if self.beat else None

    @property
    def mr_name(self) -> str | None:
        return self.mr_user.name if self.mr_user else None

    __table_args__ = (
        Index("ix_stockist_visits_company_date", "company_id", "visit_date"),
    )


class FieldMeeting(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "field_meetings"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    meeting_type: Mapped[str] = mapped_column(String(40), default="CME")
    title: Mapped[str] = mapped_column(String(200))
    meeting_date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[str | None] = mapped_column(String(16))
    end_time: Mapped[str | None] = mapped_column(String(16))
    venue: Mapped[str | None] = mapped_column(String(240))
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctors.id", ondelete="SET NULL"))
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"))
    attendees_count: Mapped[int] = mapped_column(Integer, default=0)
    attendee_names: Mapped[list] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    agenda: Mapped[str | None] = mapped_column(Text)
    outcome: Mapped[str | None] = mapped_column(Text)
    expenses_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    status: Mapped[str] = mapped_column(String(20), default="completed")
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)

    user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")
    doctor: Mapped["Doctor | None"] = relationship("Doctor", viewonly=True, lazy="selectin")
    territory: Mapped["Territory | None"] = relationship("Territory", viewonly=True, lazy="selectin")

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    @property
    def doctor_name(self) -> str | None:
        return self.doctor.name if self.doctor else None

    __table_args__ = (
        Index("ix_field_meetings_company_date", "company_id", "meeting_date"),
    )
