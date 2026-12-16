import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class VisitFieldType(str, enum.Enum):
    TEXT = "text"
    TEXTAREA = "textarea"
    NUMBER = "number"
    DECIMAL = "decimal"
    DATE = "date"
    TIME = "time"
    DATETIME = "datetime"
    CHECKBOX = "checkbox"
    RADIO = "radio"
    SELECT = "select"
    MULTISELECT = "multiselect"
    CURRENCY = "currency"
    GPS = "gps"
    ATTACHMENT = "attachment"


class VisitOptionsSource(str, enum.Enum):
    RETAILERS = "retailers"
    DOCTORS = "doctors"
    PRACTICE_LOCATIONS = "practice_locations"
    PRODUCTS = "products"
    COMPETITORS = "competitors"
    HOSPITALS = "hospitals"
    TERRITORIES = "territories"
    BEATS = "beats"
    STATIC = "static"


class VisitSectionKey(str, enum.Enum):
    VISIT_CONTEXT = "visit_context"
    PRODUCT_OBSERVATION = "product_observation"
    COMPETITOR_OBSERVATION = "competitor_observation"
    DOCTOR_REFERENCES = "doctor_references"
    PRESCRIPTION_OBSERVATION = "prescription_observation"
    VISIT_OUTCOME = "visit_outcome"
    ATTACHMENTS = "attachments"


REQUIRED_SECTION_DEFAULTS: list[dict[str, str]] = [
    {"section_key": VisitSectionKey.VISIT_CONTEXT.value, "label": "Visit Context", "icon": "map-pin"},
    {"section_key": VisitSectionKey.PRODUCT_OBSERVATION.value, "label": "Product Observation", "icon": "package"},
    {"section_key": VisitSectionKey.COMPETITOR_OBSERVATION.value, "label": "Competitor Observation", "icon": "shield"},
    {"section_key": VisitSectionKey.DOCTOR_REFERENCES.value, "label": "Doctor References", "icon": "stethoscope"},
    {"section_key": VisitSectionKey.PRESCRIPTION_OBSERVATION.value, "label": "Prescription Observation", "icon": "clipboard"},
    {"section_key": VisitSectionKey.VISIT_OUTCOME.value, "label": "Visit Outcome", "icon": "flag"},
    {"section_key": VisitSectionKey.ATTACHMENTS.value, "label": "Attachments", "icon": "paperclip"},
]


def _default_role_visibility() -> dict[str, list[str]]:
    return {
        "view": ["field_staff", "manager", "admin", "super_admin"],
        "edit": ["field_staff", "manager", "admin", "super_admin"],
        "submit": ["field_staff", "manager", "admin", "super_admin"],
        "cancel": ["field_staff", "manager", "admin", "super_admin"],
        "approve": ["manager", "admin", "super_admin"],
        "manager_override": ["manager", "admin", "super_admin"],
    }


class VisitTemplate(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "visit_templates"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str | None] = mapped_column(Text)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    version: Mapped[int] = mapped_column(Integer, default=1)
    visit_type: Mapped[str] = mapped_column(String(24), default="retailer")
    version_number: Mapped[int] = mapped_column(Integer, default=1)

    # GPS policy -- stored only; Phase 5 frontend enforces it, Phase 4 does not.
    gps_required: Mapped[bool] = mapped_column(Boolean, default=False)
    checkin_required: Mapped[bool] = mapped_column(Boolean, default=False)
    checkout_required: Mapped[bool] = mapped_column(Boolean, default=False)
    minimum_accuracy: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    allowed_radius: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    radius_behavior: Mapped[str] = mapped_column(String(20), default="warn")
    manual_override_allowed: Mapped[bool] = mapped_column(Boolean, default=True)
    manual_override_reason_required: Mapped[bool] = mapped_column(Boolean, default=False)

    # Workflow settings -- config only, not enforced by the Phase 3 Retailer Visit APIs yet.
    draft_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    auto_start_after_checkin: Mapped[bool] = mapped_column(Boolean, default=False)
    allow_cancel: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_duplicate_visit_same_day: Mapped[bool] = mapped_column(Boolean, default=True)
    require_visit_outcome: Mapped[bool] = mapped_column(Boolean, default=False)
    require_product: Mapped[bool] = mapped_column(Boolean, default=False)
    require_doctor_reference: Mapped[bool] = mapped_column(Boolean, default=False)
    require_prescription: Mapped[bool] = mapped_column(Boolean, default=False)

    # Attachments
    attachments_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    max_files: Mapped[int | None] = mapped_column(Integer)
    allowed_extensions: Mapped[list | None] = mapped_column(JSONB)
    maximum_size: Mapped[int | None] = mapped_column(Integer)
    photo_required: Mapped[bool] = mapped_column(Boolean, default=False)

    # Notifications -- configuration only, this phase never sends anything based on it.
    notify_manager_submit: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_admin_submit: Mapped[bool] = mapped_column(Boolean, default=False)
    notify_mr_approval: Mapped[bool] = mapped_column(Boolean, default=False)

    # Report settings
    show_product_report: Mapped[bool] = mapped_column(Boolean, default=True)
    show_doctor_report: Mapped[bool] = mapped_column(Boolean, default=True)
    show_competitor_report: Mapped[bool] = mapped_column(Boolean, default=True)
    show_gps_report: Mapped[bool] = mapped_column(Boolean, default=True)

    # Role visibility -- {action: [role_code, ...]}, uses the existing RoleCode vocabulary.
    role_visibility: Mapped[dict] = mapped_column(JSONB, nullable=False, default=_default_role_visibility, server_default=text("'{}'::jsonb"))

    sections: Mapped[list["VisitTemplateSection"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="VisitTemplateSection.sort_order")
    active_products: Mapped[list["VisitTemplateActiveProduct"]] = relationship(cascade="all, delete-orphan", lazy="selectin")

    __table_args__ = (
        Index("ix_visit_templates_company_active", "company_id", "is_active", "is_deleted"),
        Index(
            "uq_visit_templates_company_type_default",
            "company_id",
            "visit_type",
            unique=True,
            postgresql_where=text("is_default AND NOT is_deleted"),
        ),
    )


class VisitTemplateSection(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "visit_template_sections"

    visit_template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("visit_templates.id", ondelete="CASCADE"), index=True)
    section_key: Mapped[str] = mapped_column(String(40))
    label: Mapped[str] = mapped_column(String(160))
    description: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(String(60))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    is_collapsible: Mapped[bool] = mapped_column(Boolean, default=True)

    fields: Mapped[list["VisitTemplateField"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by="VisitTemplateField.sort_order")

    __table_args__ = (
        UniqueConstraint("visit_template_id", "section_key", name="uq_visit_template_sections_template_key"),
        Index("ix_visit_template_sections_template_order", "visit_template_id", "sort_order"),
    )


class VisitTemplateField(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "visit_template_fields"

    section_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("visit_template_sections.id", ondelete="CASCADE"), index=True)
    field_key: Mapped[str] = mapped_column(String(120))
    label: Mapped[str] = mapped_column(String(160))
    placeholder: Mapped[str | None] = mapped_column(String(160))
    help_text: Mapped[str | None] = mapped_column(Text)
    field_type: Mapped[str] = mapped_column(String(20), default=VisitFieldType.TEXT.value)
    required: Mapped[bool] = mapped_column(Boolean, default=False)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    readonly: Mapped[bool] = mapped_column(Boolean, default=False)
    default_value: Mapped[dict | list | str | None] = mapped_column(JSONB)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    validation_json: Mapped[dict | None] = mapped_column(JSONB)
    options_source: Mapped[str] = mapped_column(String(30), default=VisitOptionsSource.STATIC.value)
    options_json: Mapped[list | dict | None] = mapped_column(JSONB)

    __table_args__ = (
        UniqueConstraint("section_id", "field_key", name="uq_visit_template_fields_section_key"),
        Index("ix_visit_template_fields_section_order", "section_id", "sort_order"),
    )


class VisitTemplateActiveProduct(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "visit_template_active_products"

    visit_template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("visit_templates.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)

    __table_args__ = (UniqueConstraint("visit_template_id", "product_id", name="uq_visit_template_active_products_template_product"),)


class VisitTemplateVersion(UUIDMixin, Base):
    __tablename__ = "visit_template_versions"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("visit_templates.id", ondelete="CASCADE"), index=True)
    visit_type: Mapped[str] = mapped_column(String(24), default="retailer")
    version_number: Mapped[int] = mapped_column(Integer)
    snapshot_json: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (UniqueConstraint("template_id", "version_number", name="uq_visit_template_version"),)
