import uuid
from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import ORMModel, Page
from app.services.master_csv_service import normalize_indian_phone


class WorkforceMasterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    code: str | None = Field(default=None, max_length=60)
    description: str | None = None
    is_active: bool = True

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip().upper()
        return text or None


class WorkforceMasterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    code: str | None = Field(default=None, max_length=60)
    description: str | None = None
    is_active: bool | None = None

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip().upper()
        return text or None


class WorkforceMasterRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    name: str
    code: str | None = None
    description: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class EmployeeBase(BaseModel):
    name: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    role_id: uuid.UUID | None = None
    manager_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    employee_code: str | None = None
    designation_id: uuid.UUID | None = None
    division_id: uuid.UUID | None = None
    work_type: str | None = None
    joining_date: date | None = None
    employment_status: str | None = None
    is_active: bool | None = None

    @field_validator("employee_code")
    @classmethod
    def normalize_employee_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip().upper()
        return text or None

    @field_validator("work_type", "employment_status")
    @classmethod
    def normalize_choice(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip().lower().replace(" ", "_")
        return text or None

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_indian_phone(value)


class EmployeeCreate(EmployeeBase):
    name: str
    email: EmailStr
    password: str = Field(min_length=6)
    role_id: uuid.UUID
    is_active: bool = True


class EmployeeUpdate(EmployeeBase):
    password: str | None = Field(default=None, min_length=6)


class EmployeeRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    name: str
    email: str
    phone: str | None = None
    role_id: uuid.UUID
    role_name: str | None = None
    role_code: str | None = None
    territory_id: uuid.UUID | None = None
    territory_name: str | None = None
    zone_id: uuid.UUID | None = None
    zone_name: str | None = None
    region_id: uuid.UUID | None = None
    region_name: str | None = None
    manager_id: uuid.UUID | None = None
    manager_name: str | None = None
    employee_code: str | None = None
    designation_id: uuid.UUID | None = None
    designation_name: str | None = None
    division_id: uuid.UUID | None = None
    division_name: str | None = None
    work_type: str | None = None
    joining_date: date | None = None
    employment_status: str | None = None
    is_active: bool
    is_deleted: bool
    created_at: datetime
    updated_at: datetime


class EmployeeManagerAssignmentCreate(BaseModel):
    manager_id: uuid.UUID | None = None
    effective_from: datetime | None = None


class EmployeeManagerAssignmentUpdate(BaseModel):
    manager_id: uuid.UUID | None = None
    effective_from: datetime | None = None
    effective_to: datetime | None = None
    is_active: bool | None = None


class EmployeeTerritoryAssignmentCreate(BaseModel):
    territory_id: uuid.UUID | None = None
    effective_from: datetime | None = None


class EmployeeTerritoryAssignmentUpdate(BaseModel):
    territory_id: uuid.UUID | None = None
    effective_from: datetime | None = None
    effective_to: datetime | None = None
    is_active: bool | None = None


class ManagerAssignmentRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    manager_id: uuid.UUID | None = None
    manager_name: str | None = None
    effective_from: datetime
    effective_to: datetime | None = None
    is_primary: bool
    is_active: bool
    assigned_by: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime


class TerritoryAssignmentRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    territory_name: str | None = None
    zone_name: str | None = None
    region_name: str | None = None
    effective_from: datetime
    effective_to: datetime | None = None
    is_primary: bool
    is_active: bool
    assigned_by: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime


class EmployeeAssignmentsRead(BaseModel):
    manager_assignments: list[ManagerAssignmentRead]
    territory_assignments: list[TerritoryAssignmentRead]
