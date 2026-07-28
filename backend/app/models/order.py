import enum
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class OrderStatus(str, enum.Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    DISPATCHED = "dispatched"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"


class Order(UUIDMixin, TimestampMixin, Base):
    """Auto-created from a submitted Retailer Visit's product lines that have a
    retailer_order_qty > 0 (see order_service.promote_visit_to_order) -- never created
    directly by an MR-facing form."""

    __tablename__ = "orders"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    order_reference: Mapped[str] = mapped_column(String(60), index=True)
    retailer_visit_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailer_visits.id", ondelete="RESTRICT"), index=True)
    retailer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailers.id", ondelete="RESTRICT"), index=True)
    territory_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("territories.id", ondelete="RESTRICT"), index=True)
    beat_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("beats.id", ondelete="SET NULL"), index=True)
    mr_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    order_date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), default=OrderStatus.PENDING.value, index=True)
    total_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    remarks: Mapped[str | None] = mapped_column(Text)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan", lazy="selectin")

    __table_args__ = (
        UniqueConstraint("company_id", "order_reference", name="uq_orders_company_reference"),
        UniqueConstraint("retailer_visit_id", name="uq_orders_retailer_visit"),
        Index("ix_orders_company_status_date", "company_id", "status", "order_date"),
        Index("ix_orders_company_mr_status", "company_id", "mr_user_id", "status"),
        Index("ix_orders_company_retailer_date", "company_id", "retailer_id", "order_date"),
    )


class OrderItem(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "order_items"

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), index=True)
    retailer_visit_product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailer_visit_products.id", ondelete="SET NULL"), index=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    unit_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    line_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    row_order: Mapped[int] = mapped_column(Integer, default=0)
