import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import BaseRead

NON_NEGATIVE_DECIMAL_MESSAGE = "Value cannot be negative"


def _reject_negative(value: Decimal | None) -> Decimal | None:
    if value is not None and value < 0:
        raise ValueError(NON_NEGATIVE_DECIMAL_MESSAGE)
    return value


# ---------------------------------------------------------------------------
# Product observations
# ---------------------------------------------------------------------------


class RetailerVisitProductBase(BaseModel):
    product_id: uuid.UUID
    product_price_id: uuid.UUID | None = None
    stock_available: bool | None = None
    current_stock_qty: Decimal | None = None
    monthly_sale_qty: Decimal | None = None
    purchase_qty: Decimal | None = None
    retailer_order_qty: Decimal | None = None
    estimated_prescription_count: int | None = Field(default=None, ge=0)
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    scheme: str | None = None
    availability_status: str | None = None
    observation: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int | None = None

    @field_validator("current_stock_qty", "monthly_sale_qty", "purchase_qty", "retailer_order_qty", "mrp", "ptr", "pts")
    @classmethod
    def _non_negative(cls, value: Decimal | None) -> Decimal | None:
        return _reject_negative(value)


class RetailerVisitProductCreate(RetailerVisitProductBase):
    pass


class RetailerVisitProductUpdate(BaseModel):
    product_id: uuid.UUID | None = None
    product_price_id: uuid.UUID | None = None
    stock_available: bool | None = None
    current_stock_qty: Decimal | None = None
    monthly_sale_qty: Decimal | None = None
    purchase_qty: Decimal | None = None
    retailer_order_qty: Decimal | None = None
    estimated_prescription_count: int | None = Field(default=None, ge=0)
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    scheme: str | None = None
    availability_status: str | None = None
    observation: str | None = None
    custom_values: dict[str, Any] | None = None
    row_order: int | None = None

    @field_validator("current_stock_qty", "monthly_sale_qty", "purchase_qty", "retailer_order_qty", "mrp", "ptr", "pts")
    @classmethod
    def _non_negative(cls, value: Decimal | None) -> Decimal | None:
        return _reject_negative(value)


class RetailerVisitProductRead(BaseModel):
    id: uuid.UUID
    retailer_visit_id: uuid.UUID
    product_id: uuid.UUID
    product_price_id: uuid.UUID | None = None
    stock_available: bool | None = None
    current_stock_qty: Decimal | None = None
    monthly_sale_qty: Decimal | None = None
    purchase_qty: Decimal | None = None
    retailer_order_qty: Decimal | None = None
    estimated_prescription_count: int | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    scheme: str | None = None
    availability_status: str | None = None
    observation: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Competitor observations
# ---------------------------------------------------------------------------


class RetailerVisitCompetitorBase(BaseModel):
    mapped_product_id: uuid.UUID | None = None
    competitor_product_id: uuid.UUID | None = None
    competitor_company_id: uuid.UUID | None = None
    brand_name: str | None = None
    pack: str | None = None
    strength: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    stock_qty: Decimal | None = None
    monthly_sale_qty: Decimal | None = None
    estimated_prescription_count: int | None = Field(default=None, ge=0)
    scheme: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int | None = None

    @field_validator("mrp", "ptr", "pts", "stock_qty", "monthly_sale_qty")
    @classmethod
    def _non_negative(cls, value: Decimal | None) -> Decimal | None:
        return _reject_negative(value)

    @field_validator("brand_name")
    @classmethod
    def _strip_brand(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None


class RetailerVisitCompetitorCreate(RetailerVisitCompetitorBase):
    @model_validator(mode="after")
    def _identity_required(self) -> "RetailerVisitCompetitorCreate":
        if not self.competitor_product_id and not self.brand_name:
            raise ValueError("Provide competitor_product_id or brand_name")
        return self


class RetailerVisitCompetitorUpdate(RetailerVisitCompetitorBase):
    pass


class RetailerVisitCompetitorRead(BaseModel):
    id: uuid.UUID
    retailer_visit_id: uuid.UUID
    mapped_product_id: uuid.UUID | None = None
    competitor_product_id: uuid.UUID | None = None
    competitor_company_id: uuid.UUID | None = None
    brand_name: str | None = None
    pack: str | None = None
    strength: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    stock_qty: Decimal | None = None
    monthly_sale_qty: Decimal | None = None
    estimated_prescription_count: int | None = None
    scheme: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Doctor references
# ---------------------------------------------------------------------------


class RetailerVisitDoctorReferenceBase(BaseModel):
    doctor_id: uuid.UUID
    practice_location_id: uuid.UUID | None = None
    relationship_type: str | None = None
    retailer_feedback: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int | None = None


class RetailerVisitDoctorReferenceCreate(RetailerVisitDoctorReferenceBase):
    pass


class RetailerVisitDoctorReferenceUpdate(BaseModel):
    doctor_id: uuid.UUID | None = None
    practice_location_id: uuid.UUID | None = None
    relationship_type: str | None = None
    retailer_feedback: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] | None = None
    row_order: int | None = None


class RetailerVisitDoctorReferenceRead(BaseModel):
    id: uuid.UUID
    retailer_visit_id: uuid.UUID
    doctor_id: uuid.UUID
    practice_location_id: uuid.UUID | None = None
    relationship_type: str | None = None
    retailer_feedback: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Prescription observations
# ---------------------------------------------------------------------------

PeriodType = Literal["daily", "weekly", "monthly", "visit_estimate"]
ConfidenceLevel = Literal["exact", "high", "medium", "low"]


class RetailerVisitPrescriptionBase(BaseModel):
    doctor_id: uuid.UUID
    practice_location_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    competitor_product_id: uuid.UUID | None = None
    estimated_prescription_count: int = Field(ge=0)
    period_type: PeriodType
    confidence_level: ConfidenceLevel | None = None
    source: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int | None = None


class RetailerVisitPrescriptionCreate(RetailerVisitPrescriptionBase):
    @model_validator(mode="after")
    def _identity_required(self) -> "RetailerVisitPrescriptionCreate":
        if not self.product_id and not self.competitor_product_id:
            raise ValueError("Provide product_id or competitor_product_id")
        return self


class RetailerVisitPrescriptionUpdate(BaseModel):
    doctor_id: uuid.UUID | None = None
    practice_location_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    competitor_product_id: uuid.UUID | None = None
    estimated_prescription_count: int | None = Field(default=None, ge=0)
    period_type: PeriodType | None = None
    confidence_level: ConfidenceLevel | None = None
    source: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] | None = None
    row_order: int | None = None


class RetailerVisitPrescriptionRead(BaseModel):
    id: uuid.UUID
    retailer_visit_id: uuid.UUID
    doctor_id: uuid.UUID
    practice_location_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    competitor_product_id: uuid.UUID | None = None
    estimated_prescription_count: int
    period_type: str
    confidence_level: str | None = None
    source: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    row_order: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Retailer Visit (parent)
# ---------------------------------------------------------------------------


class RetailerVisitCreate(BaseModel):
    retailer_id: uuid.UUID
    territory_id: uuid.UUID
    beat_id: uuid.UUID | None = None
    mr_user_id: uuid.UUID | None = None
    visit_date: date
    contact_person: str | None = None
    visit_purpose: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)


class RetailerVisitUpdate(BaseModel):
    visit_date: date | None = None
    contact_person: str | None = None
    visit_purpose: str | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] | None = None


class RetailerVisitListItem(BaseRead):
    company_id: uuid.UUID
    visit_reference: str
    retailer_id: uuid.UUID
    territory_id: uuid.UUID
    beat_id: uuid.UUID | None = None
    mr_user_id: uuid.UUID
    visit_date: date
    status: str
    started_at: datetime | None = None
    completed_at: datetime | None = None
    contact_person: str | None = None
    visit_purpose: str | None = None
    remarks: str | None = None
    retailer_distance_meters: Decimal | None = None
    # Denormalized display names -- resolved server-side via a join so the frontend never has
    # to bulk-fetch every retailer/territory/beat/user to label a row (that breaks once a
    # company has more of any of those masters than a single page can hold).
    retailer_name: str | None = None
    territory_name: str | None = None
    beat_name: str | None = None
    mr_name: str | None = None


class RetailerVisitRead(RetailerVisitListItem):
    custom_values: dict[str, Any] = Field(default_factory=dict)
    check_in_latitude: Decimal | None = None
    check_in_longitude: Decimal | None = None
    check_in_accuracy_meters: Decimal | None = None
    check_in_at: datetime | None = None
    check_in_location_source: str | None = None
    check_in_permission_state: str | None = None
    check_in_heading: Decimal | None = None
    check_in_speed: Decimal | None = None
    check_in_altitude: Decimal | None = None
    check_out_latitude: Decimal | None = None
    check_out_longitude: Decimal | None = None
    check_out_accuracy_meters: Decimal | None = None
    check_out_at: datetime | None = None
    check_out_location_source: str | None = None
    check_out_permission_state: str | None = None
    check_out_heading: Decimal | None = None
    check_out_speed: Decimal | None = None
    check_out_altitude: Decimal | None = None
    location_exception_reason: str | None = None


class RetailerVisitDetailRead(RetailerVisitRead):
    products: list[RetailerVisitProductRead] = Field(default_factory=list)
    competitors: list[RetailerVisitCompetitorRead] = Field(default_factory=list)
    doctor_references: list[RetailerVisitDoctorReferenceRead] = Field(default_factory=list)
    prescriptions: list[RetailerVisitPrescriptionRead] = Field(default_factory=list)
    # Set once this visit has been submitted with at least one retailer_order_qty > 0 line item
    # (see order_service.promote_visit_to_order) -- lets the MR see their order was collected
    # without needing the separate orders.view permission.
    order_id: uuid.UUID | None = None
    order_reference: str | None = None
    order_status: str | None = None


class VisitCheckInRequest(BaseModel):
    latitude: Decimal
    longitude: Decimal
    accuracy_meters: Decimal
    location_source: str
    permission_state: str
    heading: Decimal | None = None
    speed: Decimal | None = None
    altitude: Decimal | None = None
    location_exception_reason: str | None = None


class VisitCheckOutRequest(BaseModel):
    latitude: Decimal
    longitude: Decimal
    accuracy_meters: Decimal
    location_source: str
    permission_state: str
    heading: Decimal | None = None
    speed: Decimal | None = None
    altitude: Decimal | None = None


class VisitCancelRequest(BaseModel):
    reason: str = Field(min_length=1)


class VisitCheckInResponse(RetailerVisitDetailRead):
    pass


class VisitCheckOutResponse(RetailerVisitDetailRead):
    pass


class VisitSubmitResponse(RetailerVisitDetailRead):
    pass
