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
    unlock_approved: bool = False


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
    product_id: uuid.UUID
    template_id: uuid.UUID
    submitted_by: uuid.UUID
    status: EntryStatus
    retailer_id: uuid.UUID | None = None
    doctor_id: uuid.UUID | None = None
    hospital_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    gps_lat: float | None = None
    gps_lng: float | None = None
    values: list[EntryValueRead] = []


class RejectRequest(BaseModel):
    reason: str
