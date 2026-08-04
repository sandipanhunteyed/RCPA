import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import BaseRead

LeaveRequestStatusLiteral = Literal["pending", "approved", "rejected", "cancelled"]


class LeaveTypeCreate(BaseModel):
    name: str
    code: str | None = None
    annual_quota_days: int = 0
    is_paid: bool = True
    is_active: bool = True


class LeaveTypeUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    annual_quota_days: int | None = None
    is_paid: bool | None = None
    is_active: bool | None = None


class LeaveTypeRead(BaseRead):
    company_id: uuid.UUID
    name: str
    code: str | None = None
    annual_quota_days: int
    is_paid: bool


class HolidayCreate(BaseModel):
    name: str
    holiday_date: date
    is_optional: bool = False
    territory_id: uuid.UUID | None = None
    is_active: bool = True


class HolidayUpdate(BaseModel):
    name: str | None = None
    holiday_date: date | None = None
    is_optional: bool | None = None
    territory_id: uuid.UUID | None = None
    is_active: bool | None = None


class HolidayRead(BaseRead):
    company_id: uuid.UUID
    name: str
    holiday_date: date
    is_optional: bool
    territory_id: uuid.UUID | None = None


class LeaveRequestCreate(BaseModel):
    leave_type_id: uuid.UUID
    start_date: date
    end_date: date
    reason: str | None = None


class LeaveRequestReviewRequest(BaseModel):
    remarks: str | None = None


class LeaveRequestRead(BaseModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    leave_type_id: uuid.UUID
    start_date: date
    end_date: date
    total_days: int
    reason: str | None = None
    status: str
    reviewer_user_id: uuid.UUID | None = None
    review_remarks: str | None = None
    reviewed_at: datetime | None = None
    user_name: str | None = None
    leave_type_name: str | None = None
    reviewer_name: str | None = None
    created_at: datetime
    updated_at: datetime


class LeaveBalanceItem(BaseModel):
    leave_type_id: uuid.UUID
    leave_type_name: str
    annual_quota_days: int
    used_days: int
    remaining_days: int


class LeaveBalanceRead(BaseModel):
    year: int
    balances: list[LeaveBalanceItem]
