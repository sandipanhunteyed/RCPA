import uuid
from datetime import date, datetime
from typing import Any, Literal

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


class DesignationCreate(WorkforceMasterCreate):
    hierarchy_level: int | None = None


class DesignationUpdate(WorkforceMasterUpdate):
    hierarchy_level: int | None = None


class DesignationRead(WorkforceMasterRead):
    hierarchy_level: int | None = None


class RegionCreate(WorkforceMasterCreate):
    zone_id: uuid.UUID | None = None


class RegionUpdate(WorkforceMasterUpdate):
    zone_id: uuid.UUID | None = None


class RegionRead(WorkforceMasterRead):
    zone_id: uuid.UUID | None = None


class EmployeeBase(BaseModel):
    name: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    role_id: uuid.UUID | None = None
    manager_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    zone_id: uuid.UUID | None = None
    region_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    assignment_effective_from: date | None = None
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


class EmployeeManagerHistoryRead(ORMModel):
    assignment_id: uuid.UUID
    manager_id: uuid.UUID | None = None
    manager_name: str | None = None
    manager_employee_code: str | None = None
    effective_from: datetime
    effective_to: datetime | None = None
    is_primary: bool
    is_active: bool
    assigned_by_id: uuid.UUID | None = None
    assigned_by_name: str | None = None
    created_at: datetime
    updated_at: datetime


class EmployeeTerritoryHistoryRead(ORMModel):
    assignment_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    territory_name: str | None = None
    area: str | None = None
    zone: str | None = None
    region: str | None = None
    effective_from: datetime
    effective_to: datetime | None = None
    is_primary: bool
    is_active: bool
    assigned_by_id: uuid.UUID | None = None
    assigned_by_name: str | None = None
    created_at: datetime
    updated_at: datetime


class HierarchyNode(BaseModel):
    user_id: uuid.UUID
    employee_code: str | None = None
    full_name: str
    email: str
    phone: str | None = None
    role_id: uuid.UUID | None = None
    role_name: str | None = None
    designation_id: uuid.UUID | None = None
    designation_name: str | None = None
    division_id: uuid.UUID | None = None
    division_name: str | None = None
    manager_id: uuid.UUID | None = None
    manager_name: str | None = None
    territory_id: uuid.UUID | None = None
    territory_name: str | None = None
    territory_area: str | None = None
    zone_name: str | None = None
    region_name: str | None = None
    employment_status: str | None = None
    account_active: bool
    direct_report_count: int = 0
    total_descendant_count: int = 0
    warning: str | None = None
    children: list["HierarchyNode"] = Field(default_factory=list)


class HierarchyTreeResponse(BaseModel):
    items: list[HierarchyNode]
    warnings: list[str] = Field(default_factory=list)


class ReportingChainItem(BaseModel):
    user_id: uuid.UUID
    employee_code: str | None = None
    full_name: str
    role_name: str | None = None
    designation_name: str | None = None
    territory_name: str | None = None


class HierarchyEmployeeDetail(BaseModel):
    employee: EmployeeRead
    manager_chain: list[ReportingChainItem] = Field(default_factory=list)
    direct_reports: list[EmployeeRead] = Field(default_factory=list)
    descendants: list[EmployeeRead] = Field(default_factory=list)
    active_manager_assignment: EmployeeManagerHistoryRead | None = None
    active_territory_assignment: EmployeeTerritoryHistoryRead | None = None
    manager_assignment_history: list[EmployeeManagerHistoryRead] = Field(default_factory=list)
    territory_assignment_history: list[EmployeeTerritoryHistoryRead] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class WorkforceSummaryRead(BaseModel):
    total_employees: int
    active_accounts: int
    inactive_accounts: int
    active_employment: int
    inactive_employment: int
    employees_without_manager: int
    employees_without_territory: int
    employees_without_designation: int
    managers_count: int
    field_staff_count: int
    divisions_count: int
    territories_count: int


EmployeeImportAction = Literal["create", "update", "skip", "invalid"]
EmployeeImportStatus = Literal["valid", "warning", "invalid"]


class EmployeeImportRowPreview(BaseModel):
    row_number: int
    original_data: dict[str, str]
    normalized_data: dict[str, Any]
    action: EmployeeImportAction
    status: EmployeeImportStatus
    warnings: list[str] = Field(default_factory=list)
    errors: list[dict[str, str]] = Field(default_factory=list)
    resolved_references: dict[str, dict[str, str] | None] = Field(default_factory=dict)


class EmployeeImportPreviewResponse(BaseModel):
    preview_token: str
    total_rows: int
    valid_rows: int
    created: int
    updated: int
    skipped: int
    failed: int
    rows: list[EmployeeImportRowPreview]
    errors: list[dict[str, Any]] = Field(default_factory=list)


class EmployeeImportCommitResult(BaseModel):
    row_number: int
    action: Literal["created", "updated", "skipped", "failed"]
    employee_id: uuid.UUID | None = None
    employee_code: str | None = None
    name: str | None = None
    warnings: list[str] = Field(default_factory=list)
    errors: list[dict[str, str]] = Field(default_factory=list)


class EmployeeImportCommitResponse(BaseModel):
    total_rows: int
    created: int
    updated: int
    skipped: int
    failed: int
    warnings: list[str] = Field(default_factory=list)
    row_results: list[EmployeeImportCommitResult] = Field(default_factory=list)


class EmployeeImportMetadataRead(BaseModel):
    master_key: str
    display_name: str
    sample_filename: str
    accepted_headers: list[str]
    required_headers: list[str]
    optional_headers: list[str]
    unique_fields: list[str]
    relation_fields: list[str]
    validation_rules: list[str]
    import_behavior: list[str]
    example_notes: list[str]
    sample_headers: list[str]


HierarchyNode.model_rebuild()
