import uuid
from decimal import Decimal
from typing import Any

from pydantic import BaseModel

from app.models.survey import EntryStatus
from app.schemas.common import ORMModel


class EntryValueIn(BaseModel):
    field_id: uuid.UUID | None = None
    field_key: str
    value: str | int | float | bool | dict[str, Any] | list[Any] | None = None


class SurveyEntryCreate(BaseModel):
    product_id: uuid.UUID
    template_id: uuid.UUID
    status: EntryStatus = EntryStatus.DRAFT
    gps_lat: float | None = None
    gps_lng: float | None = None
    values: list[EntryValueIn]


class SurveyEntryUpdate(BaseModel):
    status: EntryStatus | None = None
    gps_lat: float | None = None
    gps_lng: float | None = None
    values: list[EntryValueIn] | None = None
    unlock_submitted: bool = False


class EntryValueRead(ORMModel):
    id: uuid.UUID
    field_id: uuid.UUID
    field_key: str
    value_text: str | None = None
    value_number: Decimal | None = None
    value_json: dict[str, Any] | list[Any] | None = None


class SurveyEntryRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    reference_code: str | None = None
    display_reference: str | None = None
    product_id: uuid.UUID
    product_name: str | None = None
    template_id: uuid.UUID
    template_name: str | None = None
    created_by: uuid.UUID | None = None
    submitted_by: uuid.UUID
    submitted_by_name: str | None = None
    submitted_by_email: str | None = None
    status: EntryStatus
    retailer_id: uuid.UUID | None = None
    retailer_name: str | None = None
    retailer_phone: str | None = None
    doctor_id: uuid.UUID | None = None
    doctor_name: str | None = None
    doctor_code: str | None = None
    doctor_phone: str | None = None
    doctor_request_id: uuid.UUID | None = None
    doctor_request_status: str | None = None
    doctor_pending_display: str | None = None
    hospital_id: uuid.UUID | None = None
    hospital_name: str | None = None
    territory_id: uuid.UUID | None = None
    area_name: str | None = None
    city: str | None = None
    gps_lat: float | None = None
    gps_lng: float | None = None
    created_at: Any | None = None
    updated_at: Any | None = None
    submitted_at: Any | None = None
    archived_at: Any | None = None
    captured_fields_count: int | None = None
    total_fields_count: int | None = None
    has_pending_master_requests: bool | None = None
    values: list[EntryValueRead] = []
