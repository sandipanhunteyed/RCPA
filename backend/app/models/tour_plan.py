import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class MonthlyTourPlan(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "monthly_tour_plans"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    plan_month: Mapped[str] = mapped_column(String(7), index=True)
    title: Mapped[str | None] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_notes: Mapped[str | None] = mapped_column(Text)

    user: Mapped["User"] = relationship("User", foreign_keys=[user_id], viewonly=True, lazy="selectin")
    days: Mapped[list["TourPlanDay"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="TourPlanDay.plan_date"
    )

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    __table_args__ = (
        UniqueConstraint("company_id", "user_id", "plan_month", name="uq_mtp_company_user_month"),
        Index("ix_monthly_tour_plans_company_month", "company_id", "plan_month"),
    )


class TourPlanDay(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "tour_plan_days"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    tour_plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("monthly_tour_plans.id", ondelete="CASCADE"), index=True)
    plan_date: Mapped[date] = mapped_column(Date, index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"))
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"))
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctors.id", ondelete="SET NULL"))
    retailer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailers.id", ondelete="SET NULL"))
    planned_calls: Mapped[int] = mapped_column(Integer, default=0)
    planned_visits: Mapped[int] = mapped_column(Integer, default=0)
    work_type: Mapped[str] = mapped_column(String(40), default="field")
    notes: Mapped[str | None] = mapped_column(Text)
    execution_status: Mapped[str] = mapped_column(String(20), default="planned")
    activity_type: Mapped[str] = mapped_column(String(30), default="field")
    deviation_status: Mapped[str] = mapped_column(String(30), default="planned")
    deviation_reason: Mapped[str | None] = mapped_column(Text)
    rescheduled_to_date: Mapped[date | None] = mapped_column(Date)
    deviation_approval_status: Mapped[str] = mapped_column(String(20), default="none")
    deviation_reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    deviation_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deviation_review_notes: Mapped[str | None] = mapped_column(Text)

    territory: Mapped["Territory | None"] = relationship("Territory", viewonly=True, lazy="selectin")
    beat: Mapped["Beat | None"] = relationship("Beat", viewonly=True, lazy="selectin")
    doctor: Mapped["Doctor | None"] = relationship("Doctor", viewonly=True, lazy="selectin")
    retailer: Mapped["Retailer | None"] = relationship("Retailer", viewonly=True, lazy="selectin")

    @property
    def territory_name(self) -> str | None:
        return (self.territory.area or self.territory.name) if self.territory else None

    @property
    def beat_name(self) -> str | None:
        return self.beat.name if self.beat else None

    @property
    def doctor_name(self) -> str | None:
        return self.doctor.name if self.doctor else None

    @property
    def retailer_name(self) -> str | None:
        return self.retailer.name if self.retailer else None

    __table_args__ = (
        Index("ix_tour_plan_days_company_date", "company_id", "plan_date"),
    )
