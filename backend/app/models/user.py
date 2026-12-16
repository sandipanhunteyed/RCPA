import enum
import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Table, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class RoleCode(str, enum.Enum):
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    MANAGER = "manager"
    FIELD_STAFF = "field_staff"


role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column("role_id", UUID(as_uuid=True), ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
    Column("permission_id", UUID(as_uuid=True), ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True),
)


class Company(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "companies"
    name: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    code: Mapped[str | None] = mapped_column(String(40), unique=True)
    phone: Mapped[str | None] = mapped_column(String(32))
    email: Mapped[str | None] = mapped_column(String(180))
    address: Mapped[str | None] = mapped_column(String(500))
    gst: Mapped[str | None] = mapped_column(String(60))
    pan: Mapped[str | None] = mapped_column(String(20))
    website: Mapped[str | None] = mapped_column(String(255))
    logo_url: Mapped[str | None] = mapped_column(Text)
    brand_tagline: Mapped[str | None] = mapped_column(String(120))
    primary_color: Mapped[str | None] = mapped_column(String(20))
    attendance_lock_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    attendance_lock_time: Mapped[str] = mapped_column(String(5), default="10:30")
    office_start_time: Mapped[str] = mapped_column(String(5), default="10:30")
    office_end_time: Mapped[str] = mapped_column(String(5), default="19:00")
    saturday_end_time: Mapped[str] = mapped_column(String(5), default="17:00")
    grace_late_minutes: Mapped[int] = mapped_column(default=10)
    grace_early_minutes: Mapped[int] = mapped_column(default=10)
    weekly_off_day: Mapped[str] = mapped_column(String(12), default="sun")
    imei_lock_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    is_tenant: Mapped[bool] = mapped_column(Boolean, default=False)
    owner_company_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), index=True)
    subscription_plan: Mapped[str] = mapped_column(String(40), default="standard")
    subscription_status: Mapped[str] = mapped_column(String(20), default="active")
    subscription_start_date: Mapped[date | None] = mapped_column(Date)
    subscription_expiry_date: Mapped[date | None] = mapped_column(Date)
    user_limit: Mapped[int] = mapped_column(Integer, default=50)
    storage_limit_mb: Mapped[int] = mapped_column(Integer, default=1024)
    enabled_modules: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    feature_flags: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Permission(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "permissions"
    code: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(String(255))


class Role(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "roles"
    company_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80), index=True)
    code: Mapped[str] = mapped_column(String(40), index=True)
    description: Mapped[str | None] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    permissions: Mapped[list[Permission]] = relationship(secondary=role_permissions, lazy="selectin")


class User(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "users"
    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    role_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("roles.id", ondelete="RESTRICT"), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    zone_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("zones.id", ondelete="SET NULL"), index=True)
    region_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("regions.id", ondelete="SET NULL"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"), index=True)
    assignment_effective_from: Mapped[date | None] = mapped_column(Date)
    manager_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    employee_code: Mapped[str | None] = mapped_column(String(40), index=True)
    designation_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("designations.id", ondelete="SET NULL"), index=True)
    division_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("divisions.id", ondelete="SET NULL"), index=True)
    work_type: Mapped[str | None] = mapped_column(String(40), index=True)
    joining_date: Mapped[date | None] = mapped_column(Date)
    employment_status: Mapped[str | None] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(180), unique=True, index=True)
    phone: Mapped[str | None] = mapped_column(String(32), index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    registered_device_imei: Mapped[str | None] = mapped_column(String(80), index=True)
    device_lock_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    permission_overrides: Mapped[dict] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    role: Mapped[Role] = relationship(lazy="selectin")
    company: Mapped[Company] = relationship(viewonly=True, lazy="selectin")

    @property
    def effective_permission_codes(self) -> set[str]:
        base = {p.code for p in (self.role.permissions if self.role else [])}
        overrides = self.permission_overrides or {}
        grants = set(overrides.get("grant") or [])
        revokes = set(overrides.get("revoke") or [])
        return (base | grants) - revokes


class RefreshSession(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "refresh_sessions"
    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    replaced_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("refresh_sessions.id", ondelete="SET NULL"), index=True)
    user_agent: Mapped[str | None] = mapped_column(String(255))
    ip_address: Mapped[str | None] = mapped_column(String(80))
    user: Mapped[User] = relationship(lazy="selectin", foreign_keys=[user_id])
