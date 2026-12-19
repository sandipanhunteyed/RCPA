import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class CampaignOwnerType(str, enum.Enum):
    PLATFORM = "PLATFORM"
    TENANT = "TENANT"


class CampaignPlacement(str, enum.Enum):
    MOBILE_HOME_CAROUSEL = "MOBILE_HOME_CAROUSEL"
    MOBILE_AFTER_LOGIN = "MOBILE_AFTER_LOGIN"
    MOBILE_ALERT_INTERSTITIAL = "MOBILE_ALERT_INTERSTITIAL"
    MOBILE_POPUP = "MOBILE_POPUP"
    WEB_POPUP = "WEB_POPUP"
    ADMIN_PORTAL_BANNER = "ADMIN_PORTAL_BANNER"


class CampaignActionType(str, enum.Enum):
    NONE = "NONE"
    EXTERNAL_URL = "EXTERNAL_URL"
    DEEP_LINK = "DEEP_LINK"
    WHATSAPP = "WHATSAPP"
    PHONE = "PHONE"
    INTERNAL_ROUTE = "INTERNAL_ROUTE"


class CampaignAudienceType(str, enum.Enum):
    ALL_TENANTS = "ALL_TENANTS"
    SELECTED_TENANTS = "SELECTED_TENANTS"
    ALL_MY_TENANT_USERS = "ALL_MY_TENANT_USERS"
    SELECTED_USERS = "SELECTED_USERS"
    ROLE = "ROLE"


class CampaignStatus(str, enum.Enum):
    DRAFT = "draft"
    ACTIVE = "active"
    PAUSED = "paused"
    ARCHIVED = "archived"


class CampaignFrequencyCap(str, enum.Enum):
    EVERY_LAUNCH = "EVERY_LAUNCH"
    ONCE_PER_SESSION = "ONCE_PER_SESSION"
    ONCE_PER_DAY = "ONCE_PER_DAY"
    ONCE_PER_APP_VERSION = "ONCE_PER_APP_VERSION"
    ONCE_EVER = "ONCE_EVER"


class CampaignEventType(str, enum.Enum):
    IMPRESSION = "impression"
    CLICK = "click"
    DISMISS = "dismiss"


class Campaign(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "campaigns"

    owner_type: Mapped[str] = mapped_column(String(20), default=CampaignOwnerType.TENANT.value, index=True)
    owner_tenant_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str | None] = mapped_column(Text)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    placement: Mapped[str] = mapped_column(String(40), default=CampaignPlacement.WEB_POPUP.value, index=True)

    image_url: Mapped[str | None] = mapped_column(Text)
    image_url_carousel: Mapped[str | None] = mapped_column(Text)
    image_url_mobile_popup: Mapped[str | None] = mapped_column(Text)
    image_url_web_popup: Mapped[str | None] = mapped_column(Text)
    focal_x: Mapped[float] = mapped_column(Float, default=0.5)
    focal_y: Mapped[float] = mapped_column(Float, default=0.5)

    action_type: Mapped[str] = mapped_column(String(30), default=CampaignActionType.NONE.value)
    action_destination: Mapped[str | None] = mapped_column(Text)

    audience_type: Mapped[str] = mapped_column(String(30), default=CampaignAudienceType.ALL_MY_TENANT_USERS.value, index=True)
    audience_details: Mapped[dict[str, Any] | None] = mapped_column(JSON().with_variant(JSONB(), "postgresql"), default=dict)

    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    end_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    status: Mapped[str] = mapped_column(String(20), default=CampaignStatus.DRAFT.value, index=True)
    priority: Mapped[int] = mapped_column(Integer, default=0, index=True)
    frequency_cap: Mapped[str] = mapped_column(String(30), default=CampaignFrequencyCap.ONCE_PER_DAY.value)

    qr_token: Mapped[str | None] = mapped_column(String(40), unique=True, index=True)
    scan_count: Mapped[int] = mapped_column(Integer, default=0)

    impressions_count: Mapped[int] = mapped_column(Integer, default=0)
    clicks_count: Mapped[int] = mapped_column(Integer, default=0)
    dismissals_count: Mapped[int] = mapped_column(Integer, default=0)

    @property
    def product_ids(self) -> list[uuid.UUID]:
        raw = (self.audience_details or {}).get("product_ids") or []
        out: list[uuid.UUID] = []
        for item in raw:
            try:
                out.append(uuid.UUID(str(item)))
            except (ValueError, TypeError):
                pass
        if not out and self.product_id:
            out.append(self.product_id)
        return out

    __table_args__ = (
        Index("ix_campaigns_delivery", "status", "placement", "start_at", "end_at"),
        Index("ix_campaigns_owner", "owner_type", "owner_tenant_id", "status"),
    )


class CampaignEvent(UUIDMixin, Base):
    __tablename__ = "campaign_events"

    campaign_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("campaigns.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[str | None] = mapped_column(String(120), index=True)
    event_type: Mapped[str] = mapped_column(String(20), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)

    __table_args__ = (
        Index("ix_campaign_events_campaign_type", "campaign_id", "event_type", "created_at"),
    )


class CampaignDoctorQr(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "campaign_doctor_qrs"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    campaign_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("campaigns.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctors.id", ondelete="SET NULL"), index=True, nullable=True)
    mr_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True)
    qr_token: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    scan_count: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    form_config: Mapped[dict[str, Any] | None] = mapped_column(JSON().with_variant(JSONB(), "postgresql"), default=dict)

    __table_args__ = (
        Index("ix_campaign_doctor_qr_lookup", "company_id", "campaign_id", "doctor_id", "mr_user_id"),
    )


class CampaignPatientLead(UUIDMixin, Base):
    __tablename__ = "campaign_patient_leads"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    campaign_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("campaigns.id", ondelete="CASCADE"), index=True)
    qr_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("campaign_doctor_qrs.id", ondelete="SET NULL"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctors.id", ondelete="SET NULL"), index=True)
    doctor_name: Mapped[str | None] = mapped_column(String(180))
    mr_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    patient_name: Mapped[str] = mapped_column(String(180))
    phone: Mapped[str] = mapped_column(String(32), index=True)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class UserDoctorAssignment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "user_doctor_assignments"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctors.id", ondelete="CASCADE"), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    __table_args__ = (
        UniqueConstraint("company_id", "user_id", "doctor_id", name="uq_user_doctor_assignment"),
    )
