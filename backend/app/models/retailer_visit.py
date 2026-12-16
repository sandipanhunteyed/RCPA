import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class VisitStatus(str, enum.Enum):
    DRAFT = "draft"
    CHECKED_IN = "checked_in"
    IN_PROGRESS = "in_progress"
    SUBMITTED = "submitted"
    CANCELLED = "cancelled"


class RetailerVisit(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "retailer_visits"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    visit_reference: Mapped[str] = mapped_column(String(60), index=True)
    retailer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailers.id", ondelete="RESTRICT"), index=True)
    territory_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("territories.id", ondelete="RESTRICT"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"), index=True)
    mr_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    visit_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), default=VisitStatus.DRAFT.value, index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    contact_person: Mapped[str | None] = mapped_column(String(160))
    visit_purpose: Mapped[str | None] = mapped_column(String(160))
    remarks: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    template_version_id: Mapped[uuid.UUID | None] = mapped_column()
    template_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)

    # Check-in GPS -- independent of Retailer master GPS (Phase 2) and of check-out GPS below.
    check_in_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_in_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_in_accuracy_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    check_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    check_in_location_source: Mapped[str | None] = mapped_column(String(20))
    check_in_permission_state: Mapped[str | None] = mapped_column(String(20))
    check_in_heading: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    check_in_speed: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    check_in_altitude: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))

    # Check-out GPS -- captured independently, never overwrites check-in.
    check_out_latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_out_longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    check_out_accuracy_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    check_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    check_out_location_source: Mapped[str | None] = mapped_column(String(20))
    check_out_permission_state: Mapped[str | None] = mapped_column(String(20))
    check_out_heading: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    check_out_speed: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    check_out_altitude: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))

    retailer_distance_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    location_exception_reason: Mapped[str | None] = mapped_column(Text)

    products: Mapped[list["RetailerVisitProduct"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="RetailerVisitProduct.row_order")
    competitors: Mapped[list["RetailerVisitCompetitor"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="RetailerVisitCompetitor.row_order")
    doctor_references: Mapped[list["RetailerVisitDoctorReference"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="RetailerVisitDoctorReference.row_order")
    prescriptions: Mapped[list["RetailerVisitPrescription"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="RetailerVisitPrescription.row_order")

    # Read-only display relationships -- let list/detail responses denormalize names in one
    # query instead of the frontend trying to bulk-fetch every retailer/territory/beat/user
    # (which breaks once a company has more than one page of any of those masters).
    retailer: Mapped["Retailer"] = relationship("Retailer", viewonly=True, lazy="selectin")
    territory: Mapped["Territory"] = relationship("Territory", viewonly=True, lazy="selectin")
    beat: Mapped["Beat | None"] = relationship("Beat", viewonly=True, lazy="selectin")
    mr_user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")
    # One-to-one: Order.retailer_visit_id is unique, so at most one Order ever exists per visit.
    # Lets the MR see, right on the visit they just submitted, whether their retailer_order_qty
    # entries turned into a real order -- without granting them the separate orders.view
    # permission needed to browse the full Orders section.
    order: Mapped["Order | None"] = relationship("Order", viewonly=True, lazy="selectin", uselist=False)

    # Plain @property (not mapped columns) so Pydantic's from_attributes picks these up via a
    # simple getattr, regardless of whether a route builds its response by hand or lets
    # FastAPI's response_model validate the ORM object directly.
    @property
    def retailer_name(self) -> str | None:
        return self.retailer.name if self.retailer else None

    @property
    def territory_name(self) -> str | None:
        if not self.territory:
            return None
        return self.territory.area or self.territory.name

    @property
    def beat_name(self) -> str | None:
        return self.beat.name if self.beat else None

    @property
    def order_id(self) -> uuid.UUID | None:
        return self.order.id if self.order else None

    @property
    def order_reference(self) -> str | None:
        return self.order.order_reference if self.order else None

    @property
    def order_status(self) -> str | None:
        return self.order.status if self.order else None

    @property
    def mr_name(self) -> str | None:
        return self.mr_user.name if self.mr_user else None

    __table_args__ = (
        UniqueConstraint("company_id", "visit_reference", name="uq_retailer_visits_company_reference"),
        Index("ix_retailer_visits_company_status_date", "company_id", "status", "visit_date"),
        Index("ix_retailer_visits_company_mr_status", "company_id", "mr_user_id", "status"),
        Index("ix_retailer_visits_company_retailer_date", "company_id", "retailer_id", "visit_date"),
        Index("ix_retailer_visits_company_territory_status", "company_id", "territory_id", "status"),
        Index("ix_retailer_visits_company_beat_date", "company_id", "beat_id", "visit_date"),
    )


class RetailerVisitProduct(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "retailer_visit_products"

    retailer_visit_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailer_visits.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), index=True)
    product_price_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("product_prices.id", ondelete="SET NULL"), index=True)
    stock_available: Mapped[bool | None] = mapped_column(Boolean)
    current_stock_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    monthly_sale_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    purchase_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    retailer_order_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    estimated_prescription_count: Mapped[int | None] = mapped_column(Integer)
    mrp: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    ptr: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    pts: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    scheme: Mapped[str | None] = mapped_column(Text)
    availability_status: Mapped[str | None] = mapped_column(String(40))
    observation: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    row_order: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (Index("ix_retailer_visit_products_visit_order", "retailer_visit_id", "row_order"),)


class RetailerVisitCompetitor(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "retailer_visit_competitors"

    retailer_visit_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailer_visits.id", ondelete="CASCADE"), index=True)
    mapped_product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    competitor_product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("competitors.id", ondelete="SET NULL"), index=True)
    competitor_company_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), index=True)
    brand_name: Mapped[str | None] = mapped_column(String(180))
    pack: Mapped[str | None] = mapped_column(String(120))
    strength: Mapped[str | None] = mapped_column(String(120))
    mrp: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    ptr: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    pts: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    stock_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    monthly_sale_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    estimated_prescription_count: Mapped[int | None] = mapped_column(Integer)
    scheme: Mapped[str | None] = mapped_column(Text)
    remarks: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    template_version_id: Mapped[uuid.UUID | None] = mapped_column()
    template_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    row_order: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (
        CheckConstraint("competitor_product_id IS NOT NULL OR brand_name IS NOT NULL", name="ck_retailer_visit_competitors_identity_required"),
        Index("ix_retailer_visit_competitors_visit_order", "retailer_visit_id", "row_order"),
    )


class RetailerVisitDoctorReference(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "retailer_visit_doctor_references"

    retailer_visit_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailer_visits.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="RESTRICT"), index=True)
    practice_location_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), index=True)
    relationship_type: Mapped[str | None] = mapped_column(String(60))
    retailer_feedback: Mapped[str | None] = mapped_column(Text)
    remarks: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    template_version_id: Mapped[uuid.UUID | None] = mapped_column()
    template_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    row_order: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (Index("ix_retailer_visit_doctor_refs_visit_order", "retailer_visit_id", "row_order"),)


class RetailerVisitPrescription(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "retailer_visit_prescriptions"

    retailer_visit_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailer_visits.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="RESTRICT"), index=True)
    practice_location_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctor_practice_locations.id", ondelete="SET NULL"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    competitor_product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("competitors.id", ondelete="SET NULL"), index=True)
    estimated_prescription_count: Mapped[int] = mapped_column(Integer)
    period_type: Mapped[str] = mapped_column(String(20))
    confidence_level: Mapped[str | None] = mapped_column(String(20))
    source: Mapped[str | None] = mapped_column(String(60))
    remarks: Mapped[str | None] = mapped_column(Text)
    custom_values: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb"))
    client_uuid: Mapped[str | None] = mapped_column(String(80), index=True)
    template_version_id: Mapped[uuid.UUID | None] = mapped_column()
    template_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    hierarchy_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    row_order: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (
        CheckConstraint("estimated_prescription_count >= 0", name="ck_retailer_visit_prescriptions_count_non_negative"),
        CheckConstraint("period_type IN ('daily','weekly','monthly','visit_estimate')", name="ck_retailer_visit_prescriptions_period_type"),
        CheckConstraint("confidence_level IS NULL OR confidence_level IN ('exact','high','medium','low')", name="ck_retailer_visit_prescriptions_confidence_level"),
        CheckConstraint("product_id IS NOT NULL OR competitor_product_id IS NOT NULL", name="ck_retailer_visit_prescriptions_identity_required"),
        Index("ix_retailer_visit_prescriptions_visit_order", "retailer_visit_id", "row_order"),
    )
