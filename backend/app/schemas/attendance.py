import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import ORMModel

AttendanceStatusLiteral = Literal["present", "absent", "half_day", "on_leave"]


class AttendancePunchRequest(BaseModel):
    latitude: Decimal
    longitude: Decimal
    accuracy_meters: Decimal
    location_source: str
    permission_state: str
    heading: Decimal | None = None
    speed: Decimal | None = None
    altitude: Decimal | None = None


class AttendanceMarkRequest(BaseModel):
    user_id: uuid.UUID
    attendance_date: date
    status: AttendanceStatusLiteral
    remarks: str | None = None


class AttendanceRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    attendance_date: date
    status: str
    punch_in_at: datetime | None = None
    punch_in_latitude: Decimal | None = None
    punch_in_longitude: Decimal | None = None
    punch_out_at: datetime | None = None
    punch_out_latitude: Decimal | None = None
    punch_out_longitude: Decimal | None = None
    total_hours: Decimal | None = None
    is_late: bool
    remarks: str | None = None
    marked_by_user_id: uuid.UUID | None = None
    user_name: str | None = None
    marked_by_name: str | None = None
    created_at: datetime
    updated_at: datetime


class AttendanceSummary(BaseModel):
    date: date
    present: int
    half_day: int
    on_leave: int
    absent: int
    late: int
    scoped_employees: int
