import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class FieldType(str, enum.Enum):
    TEXT = "text"
    NUMBER = "number"
    PHONE = "phone"
    DROPDOWN = "dropdown"
    MULTI_SELECT = "multi_select"
    DATE = "date"
    TEXTAREA = "textarea"
    BOOLEAN = "boolean"
    CURRENCY = "currency"
    GPS = "gps"
    FILE = "file"


class OptionsSource(str, enum.Enum):
    STATIC = "static"
    PRODUCT_MASTER = "product_master"
    RETAILER_MASTER = "retailer_master"
    COMPETITOR_MASTER = "competitor_master"
    DOCTOR_MASTER = "doctor_master"
    HOSPITAL_MASTER = "hospital_master"
    SPECIALITY_MASTER = "speciality_master"
    DEGREE_MASTER = "degree_master"
    TERRITORY_MASTER = "territory_master"
    COMPANY_MASTER = "company_master"
    ROLE_MASTER = "role_master"
    EMPLOYEE_MASTER = "employee_master"
    DIVISION_MASTER = "division_master"
    DESIGNATION_MASTER = "designation_master"
    ZONE_MASTER = "zone_master"
    REGION_MASTER = "region_master"


class EntryStatus(str, enum.Enum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    ARCHIVED = "archived"


class SurveyTemplate(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "survey_templates"
    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    target_count: Mapped[int] = mapped_column(Integer, default=40)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    fields: Mapped[list["SurveyTemplateField"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="SurveyTemplateField.sort_order")
    __table_args__ = (
        UniqueConstraint("company_id", "product_id", "name", "is_deleted", name="uq_templates_company_product_name_deleted"),
        Index("ix_templates_company_product_active", "company_id", "product_id", "is_active", "is_deleted"),
    )


class SurveyTemplateField(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "survey_template_fields"
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("survey_templates.id", ondelete="CASCADE"), index=True)
    field_key: Mapped[str] = mapped_column(String(120), index=True)
    label: Mapped[str] = mapped_column(String(160))
    field_type: Mapped[FieldType] = mapped_column(Enum(FieldType), default=FieldType.TEXT)
    required: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    placeholder: Mapped[str | None] = mapped_column(String(160))
    options_source: Mapped[OptionsSource] = mapped_column(Enum(OptionsSource), default=OptionsSource.STATIC)
    options_json: Mapped[list | dict | None] = mapped_column(JSONB)
    auto_master_mapping: Mapped[str | None] = mapped_column(String(120), index=True)
    section: Mapped[str | None] = mapped_column(String(80))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    __table_args__ = (
        UniqueConstraint("template_id", "field_key", name="uq_template_fields_template_key"),
        Index("ix_template_fields_template_order", "template_id", "sort_order", "is_active"),
    )


class SurveyEntry(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "survey_entries"
    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    reference_code: Mapped[str | None] = mapped_column(String(40), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), index=True)
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("survey_templates.id", ondelete="RESTRICT"), index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    submitted_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    status: Mapped[EntryStatus] = mapped_column(Enum(EntryStatus), default=EntryStatus.DRAFT, index=True)
    retailer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailers.id", ondelete="SET NULL"), index=True)
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctors.id", ondelete="SET NULL"), index=True)
    hospital_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("hospitals.id", ondelete="SET NULL"), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    gps_lat: Mapped[float | None] = mapped_column(Float)
    gps_lng: Mapped[float | None] = mapped_column(Float)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    values: Mapped[list["SurveyEntryValue"]] = relationship(cascade="all, delete-orphan", lazy="selectin")
    __table_args__ = (
        UniqueConstraint("company_id", "reference_code", name="uq_survey_entries_company_reference"),
        Index("ix_entries_company_product_status_created", "company_id", "product_id", "status", "created_at"),
        Index("ix_entries_company_status_submitted", "company_id", "status", "submitted_at"),
        Index("ix_entries_company_product_submitted", "company_id", "product_id", "submitted_at"),
        Index("ix_entries_submitted_by_submitted", "submitted_by", "submitted_at"),
        Index("ix_entries_company_user_status", "company_id", "submitted_by", "status"),
        Index("ix_entries_company_territory_status", "company_id", "territory_id", "status"),
    )


class SurveyEntryValue(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "survey_entry_values"
    survey_entry_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("survey_entries.id", ondelete="CASCADE"), index=True)
    field_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("survey_template_fields.id", ondelete="RESTRICT"), index=True)
    field_key: Mapped[str] = mapped_column(String(120), index=True)
    value_text: Mapped[str | None] = mapped_column(Text)
    value_number: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    value_json: Mapped[dict | list | None] = mapped_column(JSONB)
    __table_args__ = (Index("ix_entry_values_entry_key", "survey_entry_id", "field_key"),)


class SurveyEntryCompetitor(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "survey_entry_competitors"
    survey_entry_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("survey_entries.id", ondelete="CASCADE"), index=True)
    competitor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("competitors.id", ondelete="SET NULL"), index=True)
    name: Mapped[str | None] = mapped_column(String(180))
    mrp: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    __table_args__ = (Index("ix_entry_competitors_entry_order", "survey_entry_id", "sort_order"),)
