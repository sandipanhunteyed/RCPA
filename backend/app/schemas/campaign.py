import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import ORMModel

OwnerTypeLiteral = Literal["PLATFORM", "TENANT"]
PlacementLiteral = Literal[
    "MOBILE_HOME_CAROUSEL",
    "MOBILE_AFTER_LOGIN",
    "MOBILE_ALERT_INTERSTITIAL",
    "MOBILE_POPUP",
    "WEB_POPUP",
    "ADMIN_PORTAL_BANNER",
]
ActionTypeLiteral = Literal["NONE", "EXTERNAL_URL", "DEEP_LINK", "WHATSAPP", "PHONE", "INTERNAL_ROUTE"]
AudienceTypeLiteral = Literal["ALL_TENANTS", "SELECTED_TENANTS", "ALL_MY_TENANT_USERS", "SELECTED_USERS", "ROLE"]
StatusLiteral = Literal["draft", "active", "paused", "archived"]
FrequencyCapLiteral = Literal["EVERY_LAUNCH", "ONCE_PER_SESSION", "ONCE_PER_DAY", "ONCE_PER_APP_VERSION", "ONCE_EVER"]


def _validate_external_url(action_type: str | None, action_destination: str | None) -> None:
    if action_type == "EXTERNAL_URL" and action_destination:
        dest = action_destination.strip()
        if not (dest.startswith("http://") or dest.startswith("https://")):
            raise ValueError("EXTERNAL_URL destination must start with http:// or https://")


class CampaignCreate(BaseModel):
    owner_type: OwnerTypeLiteral = "TENANT"
    owner_tenant_id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    body: str | None = None
    product_id: uuid.UUID | None = None
    product_ids: list[uuid.UUID] = Field(default_factory=list)
    placement: PlacementLiteral = "WEB_POPUP"
    image_url: str | None = None
    image_url_carousel: str | None = None
    image_url_mobile_popup: str | None = None
    image_url_web_popup: str | None = None
    focal_x: float = Field(default=0.5, ge=0.0, le=1.0)
    focal_y: float = Field(default=0.5, ge=0.0, le=1.0)
    action_type: ActionTypeLiteral = "NONE"
    action_destination: str | None = None
    audience_type: AudienceTypeLiteral = "ALL_MY_TENANT_USERS"
    audience_details: dict[str, Any] = Field(default_factory=dict)
    start_at: datetime
    end_at: datetime
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    status: StatusLiteral = "draft"
    priority: int = 0
    frequency_cap: FrequencyCapLiteral = "ONCE_PER_DAY"

    @model_validator(mode="after")
    def _validate(self) -> "CampaignCreate":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        _validate_external_url(self.action_type, self.action_destination)
        return self


class CampaignUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    body: str | None = None
    product_id: uuid.UUID | None = None
    product_ids: list[uuid.UUID] | None = None
    placement: PlacementLiteral | None = None
    image_url: str | None = None
    image_url_carousel: str | None = None
    image_url_mobile_popup: str | None = None
    image_url_web_popup: str | None = None
    focal_x: float | None = Field(default=None, ge=0.0, le=1.0)
    focal_y: float | None = Field(default=None, ge=0.0, le=1.0)
    action_type: ActionTypeLiteral | None = None
    action_destination: str | None = None
    audience_type: AudienceTypeLiteral | None = None
    audience_details: dict[str, Any] | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    timezone: str | None = Field(default=None, max_length=64)
    priority: int | None = None
    frequency_cap: FrequencyCapLiteral | None = None

    @model_validator(mode="after")
    def _validate(self) -> "CampaignUpdate":
        if self.start_at and self.end_at and self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        _validate_external_url(self.action_type, self.action_destination)
        return self


class CampaignRead(ORMModel):
    id: uuid.UUID
    owner_type: str
    owner_tenant_id: uuid.UUID | None = None
    created_by: uuid.UUID | None = None
    updated_by: uuid.UUID | None = None
    title: str
    body: str | None = None
    product_id: uuid.UUID | None = None
    product_ids: list[uuid.UUID] = Field(default_factory=list)
    placement: str
    image_url: str | None = None
    image_url_carousel: str | None = None
    image_url_mobile_popup: str | None = None
    image_url_web_popup: str | None = None
    focal_x: float
    focal_y: float
    action_type: str
    action_destination: str | None = None
    audience_type: str
    audience_details: dict[str, Any] | None = None
    start_at: datetime
    end_at: datetime
    timezone: str
    status: str
    priority: int
    frequency_cap: str
    impressions_count: int
    clicks_count: int
    dismissals_count: int
    qr_token: str | None = None
    scan_count: int = 0
    created_at: datetime
    updated_at: datetime


class CampaignUploadResponse(BaseModel):
    image_url: str


class CampaignEventResponse(BaseModel):
    ok: bool = True
    campaign_id: uuid.UUID
    event_type: str


class DoctorQrCreate(BaseModel):
    doctor_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    form_config: dict[str, Any] | None = None


class DoctorQrFormConfigUpdate(BaseModel):
    form_config: dict[str, Any] = Field(default_factory=dict)


class DoctorQrRead(BaseModel):
    id: uuid.UUID
    company_id: uuid.UUID
    campaign_id: uuid.UUID
    campaign_title: str
    product_id: uuid.UUID | None = None
    product_name: str | None = None
    doctor_id: uuid.UUID | None = None
    doctor_name: str | None = None
    mr_user_id: uuid.UUID | None = None
    mr_name: str | None = None
    qr_token: str
    scan_count: int
    leads_count: int = 0
    is_active: bool
    form_config: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class PublicQrInfo(BaseModel):
    qr_token: str
    company_name: str
    company_logo_url: str | None = None
    campaign_title: str
    campaign_body: str | None = None
    product_name: str | None = None
    product_names: list[str] = Field(default_factory=list)
    doctor_name: str | None = None
    is_active: bool
    form_config: dict[str, Any] = Field(default_factory=dict)


class PatientLeadSubmit(BaseModel):
    patient_name: str = Field(min_length=2, max_length=180)
    phone: str = Field(min_length=7, max_length=20)
    doctor_name: str | None = None


class PatientLeadRead(BaseModel):
    id: uuid.UUID
    campaign_id: uuid.UUID
    campaign_title: str | None = None
    product_id: uuid.UUID | None = None
    product_name: str | None = None
    doctor_id: uuid.UUID | None = None
    doctor_name: str | None = None
    mr_user_id: uuid.UUID | None = None
    mr_name: str | None = None
    patient_name: str
    phone: str
    submitted_at: datetime


class UserDoctorAssignmentUpdate(BaseModel):
    doctor_ids: list[uuid.UUID] = Field(default_factory=list)


class UserDoctorAssignmentRead(BaseModel):
    user_id: uuid.UUID
    user_name: str
    role_code: str | None = None
    doctor_ids: list[uuid.UUID] = Field(default_factory=list)
    doctor_names: list[str] = Field(default_factory=list)
