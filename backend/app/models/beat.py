import uuid

from sqlalchemy import ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.master import CompanyScoped


class Beat(UUIDMixin, TimestampMixin, CompanyScoped, Base):
    __tablename__ = "beats"

    territory_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("territories.id", ondelete="RESTRICT"), index=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    code: Mapped[str | None] = mapped_column(String(60), index=True)
    description: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        UniqueConstraint("company_id", "territory_id", "name", "is_deleted", name="uq_beats_company_territory_name_deleted"),
        Index("ix_beats_company_active", "company_id", "is_active", "is_deleted"),
        Index("ix_beats_company_territory", "company_id", "territory_id"),
    )
