import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Numeric, String, Text, UniqueConstraint, and_
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, foreign, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class CompanyScoped:
    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Product(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "products"
    name: Mapped[str] = mapped_column(String(160), index=True)
    sku: Mapped[str | None] = mapped_column(String(80), index=True)
    brand: Mapped[str | None] = mapped_column(String(120))
    category: Mapped[str | None] = mapped_column(String(120))
    pack: Mapped[str | None] = mapped_column(String(120))
    strength: Mapped[str | None] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)

    # Brand-owner / manufacturer -- deliberately separate from the tenant-scoping `company_id`
    # (which is a single fixed value per install), mirrors Competitor.company_master_id exactly.
    manufacturer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), index=True)
    product_group: Mapped[str | None] = mapped_column(String(120))
    composition: Mapped[str | None] = mapped_column(String(255))
    dosage_form: Mapped[str | None] = mapped_column(String(80))
    unit_of_measure: Mapped[str | None] = mapped_column(String(40))
    hsn_code: Mapped[str | None] = mapped_column(String(20))
    launch_date: Mapped[date | None] = mapped_column(Date)
    marketing_status: Mapped[str | None] = mapped_column(String(40))
    image_url: Mapped[str | None] = mapped_column(String(500))
    opening_stock: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    purchased_stock: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    current_stock: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    reorder_level: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("10.00"))

    manufacturer: Mapped["Company | None"] = relationship("Company", foreign_keys="Product.manufacturer_id", viewonly=True, lazy="selectin")

    @property
    def manufacturer_name(self) -> str | None:
        return self.manufacturer.name if self.manufacturer else None

    # Read-only: resolves the single currently-effective, active, default price row for this
    # product (see ProductPrice / product_price_service.get_active_price for the same rule
    # applied server-side). viewonly -- writes always go through product_price_service so
    # price history is preserved, never through this relationship.
    current_price: Mapped["ProductPrice | None"] = relationship(
        "ProductPrice",
        primaryjoin="and_(Product.id == foreign(ProductPrice.product_id), ProductPrice.is_default.is_(True), ProductPrice.is_active.is_(True))",
        viewonly=True,
        uselist=False,
        lazy="selectin",
    )

    @property
    def current_mrp(self) -> Decimal | None:
        return self.current_price.mrp if self.current_price else None

    @property
    def current_ptr(self) -> Decimal | None:
        return self.current_price.ptr if self.current_price else None

    @property
    def current_pts(self) -> Decimal | None:
        return self.current_price.pts if self.current_price else None

    @property
    def current_price_effective_from(self) -> date | None:
        return self.current_price.effective_from if self.current_price else None

    __table_args__ = (
        UniqueConstraint("company_id", "name", "is_deleted", name="uq_products_company_name_deleted"),
        Index("ix_products_company_active", "company_id", "is_active", "is_deleted"),
    )


class Territory(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "territories"
    name: Mapped[str] = mapped_column(String(160), index=True)
    pincode: Mapped[str | None] = mapped_column(String(6), index=True)
    area: Mapped[str | None] = mapped_column(String(160), index=True)
    city: Mapped[str | None] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(120))
    state: Mapped[str | None] = mapped_column(String(120))
    region: Mapped[str | None] = mapped_column(String(120))
    zone: Mapped[str | None] = mapped_column(String(120))
    beat: Mapped[str | None] = mapped_column(String(120))
    zone_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("zones.id", ondelete="SET NULL"), index=True)
    region_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("regions.id", ondelete="SET NULL"), index=True)
    __table_args__ = (
        UniqueConstraint("company_id", "name", "area", "is_deleted", name="uq_territories_company_name_area_deleted"),
        Index("ix_territories_company_active", "company_id", "is_active", "is_deleted"),
        Index("ix_territories_company_pincode", "company_id", "pincode"),
    )


class Speciality(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "specialities"
    name: Mapped[str] = mapped_column(String(160), index=True)
    code: Mapped[str | None] = mapped_column(String(60), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (UniqueConstraint("company_id", "name", "is_deleted", name="uq_specialities_company_name_deleted"),)


class Degree(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "degrees"
    name: Mapped[str] = mapped_column(String(160), index=True)
    code: Mapped[str | None] = mapped_column(String(60), index=True)
    short_name: Mapped[str | None] = mapped_column(String(60))
    description: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (UniqueConstraint("company_id", "name", "is_deleted", name="uq_degrees_company_name_deleted"),)


class Retailer(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "retailers"
    name: Mapped[str] = mapped_column(String(180), index=True)
    normalized_name: Mapped[str] = mapped_column(String(180), index=True)
    retailer_code: Mapped[str | None] = mapped_column(String(60), index=True)
    retailer_type: Mapped[str | None] = mapped_column(String(60))
    contact_person: Mapped[str | None] = mapped_column(String(160))
    phone: Mapped[str | None] = mapped_column(String(32), index=True)
    email: Mapped[str | None] = mapped_column(String(180), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    address: Mapped[str | None] = mapped_column(Text)
    pincode: Mapped[str | None] = mapped_column(String(6), index=True)
    gst: Mapped[str | None] = mapped_column(String(60))
    drug_license: Mapped[str | None] = mapped_column(String(80))
    extra: Mapped[dict | None] = mapped_column(JSONB, default=dict)

    # Retailer GPS foundation (Phase 2). These columns are the verified master location and
    # must only ever be changed through the Retailer Location Update request/approval workflow
    # (see services/retailer_location_service.py) -- never from a normal create/update edit.
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    location_accuracy_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    location_source: Mapped[str | None] = mapped_column(String(20))
    location_captured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    location_captured_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    location_verification_status: Mapped[str | None] = mapped_column(String(20), default="unverified")
    city: Mapped[str | None] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(120))
    state: Mapped[str | None] = mapped_column(String(120))
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"), index=True)

    # Location Intelligence: per-retailer arrival-geofence override. NULL falls back to the
    # company default (location_intelligence_service.resolve_geofence_radius).
    geofence_radius_meters: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))

    __table_args__ = (
        UniqueConstraint("company_id", "normalized_name", "territory_id", "is_deleted", name="uq_retailer_normal_area_deleted"),
        Index("ix_retailers_company_phone_area", "company_id", "phone", "territory_id"),
        Index("ix_retailers_company_active", "company_id", "is_active", "is_deleted"),
        Index("ix_retailers_company_beat", "company_id", "beat_id"),
        # Bounding-box pre-filter index for nearby search (see geo_service.bounding_box).
        Index("ix_retailers_company_lat_lon", "company_id", "latitude", "longitude"),
    )


class Competitor(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "competitors"
    name: Mapped[str] = mapped_column(String(180), index=True)
    competitor_code: Mapped[str | None] = mapped_column(String(60), index=True)
    company_master_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), index=True)
    brand: Mapped[str | None] = mapped_column(String(120))
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    pack: Mapped[str | None] = mapped_column(String(120))
    strength: Mapped[str | None] = mapped_column(String(120))
    category: Mapped[str | None] = mapped_column(String(120))
    mrp: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    ptr: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    pts: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    extra: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    __table_args__ = (
        UniqueConstraint("company_id", "product_id", "name", "is_deleted", name="uq_competitors_company_product_name_deleted"),
        Index("ix_competitors_company_active", "company_id", "is_active", "is_deleted"),
    )


class Hospital(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "hospitals"
    name: Mapped[str] = mapped_column(String(180), index=True)
    normalized_name: Mapped[str] = mapped_column(String(180), index=True)
    hospital_code: Mapped[str | None] = mapped_column(String(60), index=True)
    hospital_type: Mapped[str | None] = mapped_column(String(80))
    ownership: Mapped[str | None] = mapped_column(String(80))
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"), index=True)
    address: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(String(32), index=True)
    alternate_phone: Mapped[str | None] = mapped_column(String(32), index=True)
    email: Mapped[str | None] = mapped_column(String(180), index=True)
    departments: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (
        UniqueConstraint("company_id", "normalized_name", "territory_id", "is_deleted", name="uq_hospitals_company_name_area_deleted"),
        Index("ix_hospitals_company_active", "company_id", "is_active", "is_deleted"),
    )


class Doctor(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "doctors"
    doctor_code: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(180), index=True)
    normalized_name: Mapped[str] = mapped_column(String(180), index=True)
    doctor_category: Mapped[str] = mapped_column(String(20), default="core", server_default="core", index=True)
    speciality_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("specialities.id", ondelete="SET NULL"), index=True)
    degree_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("degrees.id", ondelete="SET NULL"), index=True)
    hospital_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("hospitals.id", ondelete="SET NULL"), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    phone: Mapped[str | None] = mapped_column(String(32), index=True)
    alternate_phone: Mapped[str | None] = mapped_column(String(32), index=True)
    email: Mapped[str | None] = mapped_column(String(180), index=True)
    registration_number: Mapped[str | None] = mapped_column(String(80), index=True)
    clinic: Mapped[str | None] = mapped_column(String(180))
    address: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str | None] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(120))
    state: Mapped[str | None] = mapped_column(String(120))
    pincode: Mapped[str | None] = mapped_column(String(6), index=True)
    __table_args__ = (
        UniqueConstraint("company_id", "doctor_code", "is_deleted", name="uq_doctors_company_code_deleted"),
        UniqueConstraint("company_id", "normalized_name", "degree_id", "hospital_id", "is_deleted", name="uq_doctors_company_name_degree_hospital_deleted"),
        Index("ix_doctors_company_active", "company_id", "is_active", "is_deleted"),
        Index("ix_doctors_company_phone", "company_id", "phone"),
    )
