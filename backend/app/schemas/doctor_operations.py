import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class DoctorCampCreate(BaseModel):
    camp_date: date
    doctor_id: uuid.UUID | None = None
    doctor_name: str = Field(min_length=1, max_length=180)
    venue: str = Field(min_length=1, max_length=240)
    start_time: str = Field(min_length=1, max_length=16)
    end_time: str = Field(min_length=1, max_length=16)
    patients_attended: int = Field(default=0, ge=0)
    prescriptions_generated: int = Field(default=0, ge=0)
    business_generated_pts: Decimal = Field(default=Decimal("0.00"), ge=0)
    pob_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    notes: str | None = None
    client_uuid: str | None = None
    prescription_items: list[dict[str, Any]] = Field(default_factory=list)
    check_in_latitude: Decimal | None = None
    check_in_longitude: Decimal | None = None


class DoctorCampRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    doctor_id: uuid.UUID | None = None
    created_by_user_id: uuid.UUID
    created_by_name: str | None = None
    camp_date: date
    doctor_name: str
    venue: str
    start_time: str
    end_time: str
    patients_attended: int
    prescriptions_generated: int
    business_generated_pts: Decimal
    pob_amount: Decimal
    notes: str | None = None
    client_uuid: str | None = None
    prescription_items: list[dict[str, Any]] = Field(default_factory=list)
    check_in_latitude: Decimal | None = None
    check_in_longitude: Decimal | None = None
    hierarchy_snapshot: dict[str, Any] | None = None
    created_at: datetime


class DoctorCallCreate(BaseModel):
    doctor_id: uuid.UUID
    practice_location_id: uuid.UUID | None = None
    call_date: date
    call_type: Literal["in_person", "phone", "campaign"] = "in_person"
    products_discussed: str | None = None
    samples_given: str | None = None
    pob_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    next_follow_up_date: date | None = None
    notes: str | None = None


class DoctorCallRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    doctor_id: uuid.UUID
    doctor_name: str | None = None
    user_id: uuid.UUID
    user_name: str | None = None
    practice_location_id: uuid.UUID | None = None
    call_date: date
    call_type: str
    products_discussed: str | None = None
    samples_given: str | None = None
    pob_amount: Decimal
    next_follow_up_date: date | None = None
    notes: str | None = None
    client_uuid: str | None = None
    prescription_items: list[dict[str, Any]] = Field(default_factory=list)
    check_in_latitude: Decimal | None = None
    check_in_longitude: Decimal | None = None
    hierarchy_snapshot: dict[str, Any] | None = None
    created_at: datetime


class DoctorBrfCreate(BaseModel):
    doctor_id: uuid.UUID
    brf_date: date
    purpose: str = Field(min_length=1, max_length=200)
    requested_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    expected_business: Decimal = Field(default=Decimal("0.00"), ge=0)
    actual_business: Decimal = Field(default=Decimal("0.00"), ge=0)
    remarks: str | None = None


class DoctorBrfReview(BaseModel):
    status: Literal["approved", "rejected", "settled"]
    actual_business: Decimal | None = Field(default=None, ge=0)
    remarks: str | None = None


class DoctorBrfRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    doctor_id: uuid.UUID
    doctor_name: str | None = None
    user_id: uuid.UUID
    user_name: str | None = None
    brf_date: date
    purpose: str
    requested_amount: Decimal
    expected_business: Decimal
    actual_business: Decimal
    status: str
    remarks: str | None = None
    reviewed_by_user_id: uuid.UUID | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
