import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field, field_validator

from app.models.visit_template import VisitFieldType, VisitOptionsSource
from app.schemas.common import BaseRead

RADIUS_BEHAVIORS = {"warn", "block"}


class VisitFieldValidationRules(BaseModel):
    minimum: float | None = None
    maximum: float | None = None
    regex: str | None = None
    allowed_values: list[Any] | None = None
    minimum_length: int | None = None
    maximum_length: int | None = None
    required_when: dict[str, Any] | None = None
    visible_when: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Fields
# ---------------------------------------------------------------------------


class VisitTemplateFieldBase(BaseModel):
    field_key: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=160)
    placeholder: str | None = None
    help_text: str | None = None
    field_type: VisitFieldType = VisitFieldType.TEXT
    required: bool = False
    visible: bool = True
    readonly: bool = False
    default_value: Any | None = None
    sort_order: int | None = None
    validation_json: VisitFieldValidationRules | None = None
    options_source: VisitOptionsSource = VisitOptionsSource.STATIC
    options_json: list[Any] | dict[str, Any] | None = None


class VisitTemplateFieldCreate(VisitTemplateFieldBase):
    section_id: uuid.UUID


class VisitTemplateFieldUpdate(BaseModel):
    field_key: str | None = Field(default=None, min_length=1, max_length=120)
    label: str | None = None
    placeholder: str | None = None
    help_text: str | None = None
    field_type: VisitFieldType | None = None
    required: bool | None = None
    visible: bool | None = None
    readonly: bool | None = None
    default_value: Any | None = None
    sort_order: int | None = None
    validation_json: VisitFieldValidationRules | None = None
    options_source: VisitOptionsSource | None = None
    options_json: list[Any] | dict[str, Any] | None = None


class VisitTemplateFieldRead(BaseModel):
    id: uuid.UUID
    section_id: uuid.UUID
    field_key: str
    label: str
    placeholder: str | None = None
    help_text: str | None = None
    field_type: str
    required: bool
    visible: bool
    readonly: bool
    default_value: Any | None = None
    sort_order: int
    validation_json: dict[str, Any] | None = None
    options_source: str
    options_json: Any | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Sections
# ---------------------------------------------------------------------------


class VisitTemplateSectionUpdate(BaseModel):
    label: str | None = None
    description: str | None = None
    icon: str | None = None
    sort_order: int | None = None
    is_enabled: bool | None = None
    is_collapsible: bool | None = None


class VisitTemplateSectionRead(BaseModel):
    id: uuid.UUID
    visit_template_id: uuid.UUID
    section_key: str
    label: str
    description: str | None = None
    icon: str | None = None
    sort_order: int
    is_enabled: bool
    is_collapsible: bool
    fields: list[VisitTemplateFieldRead] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Active products
# ---------------------------------------------------------------------------


class VisitTemplateActiveProductRead(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_name: str | None = None

    model_config = {"from_attributes": True}


class VisitTemplateActiveProductsUpdate(BaseModel):
    product_ids: list[uuid.UUID] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Template
# ---------------------------------------------------------------------------


class VisitTemplateBase(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str | None = None
    gps_required: bool = False
    checkin_required: bool = False
    checkout_required: bool = False
    minimum_accuracy: Decimal | None = None
    allowed_radius: Decimal | None = None
    radius_behavior: str = "warn"
    manual_override_allowed: bool = True
    manual_override_reason_required: bool = False
    draft_enabled: bool = True
    auto_start_after_checkin: bool = False
    allow_cancel: bool = True
    allow_duplicate_visit_same_day: bool = True
    require_visit_outcome: bool = False
    require_product: bool = False
    require_doctor_reference: bool = False
    require_prescription: bool = False
    attachments_enabled: bool = False
    max_files: int | None = None
    allowed_extensions: list[str] | None = None
    maximum_size: int | None = None
    photo_required: bool = False
    notify_manager_submit: bool = True
    notify_admin_submit: bool = False
    notify_mr_approval: bool = False
    show_product_report: bool = True
    show_doctor_report: bool = True
    show_competitor_report: bool = True
    show_gps_report: bool = True
    role_visibility: dict[str, list[str]] | None = None

    @field_validator("radius_behavior")
    @classmethod
    def _validate_radius_behavior(cls, value: str) -> str:
        if value not in RADIUS_BEHAVIORS:
            raise ValueError(f"radius_behavior must be one of {sorted(RADIUS_BEHAVIORS)}")
        return value


class VisitTemplateCreate(VisitTemplateBase):
    visit_type: str = "retailer"
    is_default: bool = False
    is_active: bool = True


class VisitTemplateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    visit_type: str | None = None
    is_active: bool | None = None
    gps_required: bool | None = None
    checkin_required: bool | None = None
    checkout_required: bool | None = None
    minimum_accuracy: Decimal | None = None
    allowed_radius: Decimal | None = None
    radius_behavior: str | None = None
    manual_override_allowed: bool | None = None
    manual_override_reason_required: bool | None = None
    draft_enabled: bool | None = None
    auto_start_after_checkin: bool | None = None
    allow_cancel: bool | None = None
    allow_duplicate_visit_same_day: bool | None = None
    require_visit_outcome: bool | None = None
    require_product: bool | None = None
    require_doctor_reference: bool | None = None
    require_prescription: bool | None = None
    attachments_enabled: bool | None = None
    max_files: int | None = None
    allowed_extensions: list[str] | None = None
    maximum_size: int | None = None
    photo_required: bool | None = None
    notify_manager_submit: bool | None = None
    notify_admin_submit: bool | None = None
    notify_mr_approval: bool | None = None
    show_product_report: bool | None = None
    show_doctor_report: bool | None = None
    show_competitor_report: bool | None = None
    show_gps_report: bool | None = None
    role_visibility: dict[str, list[str]] | None = None

    @field_validator("radius_behavior")
    @classmethod
    def _validate_radius_behavior(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in RADIUS_BEHAVIORS:
            raise ValueError(f"radius_behavior must be one of {sorted(RADIUS_BEHAVIORS)}")
        return value


class VisitTemplateRead(BaseRead):
    company_id: uuid.UUID
    name: str
    description: str | None = None
    visit_type: str = "retailer"
    version_number: int = 1
    is_default: bool
    version: int
    gps_required: bool
    checkin_required: bool
    checkout_required: bool
    minimum_accuracy: Decimal | None = None
    allowed_radius: Decimal | None = None
    radius_behavior: str
    manual_override_allowed: bool
    manual_override_reason_required: bool
    draft_enabled: bool
    auto_start_after_checkin: bool
    allow_cancel: bool
    allow_duplicate_visit_same_day: bool
    require_visit_outcome: bool
    require_product: bool
    require_doctor_reference: bool
    require_prescription: bool
    attachments_enabled: bool
    max_files: int | None = None
    allowed_extensions: list[str] | None = None
    maximum_size: int | None = None
    photo_required: bool
    notify_manager_submit: bool
    notify_admin_submit: bool
    notify_mr_approval: bool
    show_product_report: bool
    show_doctor_report: bool
    show_competitor_report: bool
    show_gps_report: bool
    role_visibility: dict[str, list[str]]


class VisitTemplateDetailRead(VisitTemplateRead):
    sections: list[VisitTemplateSectionRead] = Field(default_factory=list)
    active_products: list[VisitTemplateActiveProductRead] = Field(default_factory=list)


class VisitTemplateCloneRequest(BaseModel):
    name: str | None = None


# ---------------------------------------------------------------------------
# Reorder
# ---------------------------------------------------------------------------


class ReorderVisitSectionItem(BaseModel):
    section_id: uuid.UUID
    sort_order: int


class ReorderVisitSectionsRequest(BaseModel):
    sections: list[ReorderVisitSectionItem]


class ReorderVisitFieldItem(BaseModel):
    field_id: uuid.UUID
    sort_order: int


class ReorderVisitFieldsRequest(BaseModel):
    fields: list[ReorderVisitFieldItem]
