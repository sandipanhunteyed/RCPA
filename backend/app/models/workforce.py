import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin


class WorkforceMasterMixin:
    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    code: Mapped[str | None] = mapped_column(String(60), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)


class Division(UUIDMixin, TimestampMixin, WorkforceMasterMixin, Base):
    __tablename__ = "divisions"
    __table_args__ = (
        UniqueConstraint("company_id", "name", "is_deleted", name="uq_divisions_company_name_deleted"),
        UniqueConstraint("company_id", "code", "is_deleted", name="uq_divisions_company_code_deleted"),
        Index("ix_divisions_company_active", "company_id", "is_active", "is_deleted"),
    )


class Designation(UUIDMixin, TimestampMixin, WorkforceMasterMixin, Base):
    __tablename__ = "designations"
    hierarchy_level: Mapped[int | None] = mapped_column(Integer)
    __table_args__ = (
        UniqueConstraint("company_id", "name", "is_deleted", name="uq_designations_company_name_deleted"),
        UniqueConstraint("company_id", "code", "is_deleted", name="uq_designations_company_code_deleted"),
        Index("ix_designations_company_active", "company_id", "is_active", "is_deleted"),
    )


class Zone(UUIDMixin, TimestampMixin, WorkforceMasterMixin, Base):
    __tablename__ = "zones"
    __table_args__ = (
        UniqueConstraint("company_id", "name", "is_deleted", name="uq_zones_company_name_deleted"),
        UniqueConstraint("company_id", "code", "is_deleted", name="uq_zones_company_code_deleted"),
        Index("ix_zones_company_active", "company_id", "is_active", "is_deleted"),
    )


class Region(UUIDMixin, TimestampMixin, WorkforceMasterMixin, Base):
    __tablename__ = "regions"
    zone_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("zones.id", ondelete="SET NULL"), index=True)
    __table_args__ = (
        UniqueConstraint("company_id", "name", "is_deleted", name="uq_regions_company_name_deleted"),
        UniqueConstraint("company_id", "code", "is_deleted", name="uq_regions_company_code_deleted"),
        Index("ix_regions_company_active", "company_id", "is_active", "is_deleted"),
    )


class EmployeeManagerAssignment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "employee_manager_assignments"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    manager_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    effective_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    effective_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    assigned_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)

    __table_args__ = (
        Index("ix_emp_manager_company_user_active", "company_id", "user_id", "is_active"),
        Index("ix_emp_manager_company_manager_active", "company_id", "manager_id", "is_active"),
    )


class EmployeeTerritoryAssignment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "employee_territory_assignments"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    territory_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("territories.id", ondelete="SET NULL"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"), index=True)
    effective_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    effective_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    assigned_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)

    __table_args__ = (
        Index("ix_emp_territory_company_user_active", "company_id", "user_id", "is_active"),
        Index("ix_emp_territory_company_territory_active", "company_id", "territory_id", "is_active"),
    )
