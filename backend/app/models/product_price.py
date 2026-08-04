import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import Boolean, Date, ForeignKey, Index, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class ProductPrice(UUIDMixin, TimestampMixin, Base):
    """One row per price version for a product. Creating a new price never mutates an old
    row -- it end-dates the current default and inserts a new one (see
    product_price_service.set_product_price), so price history is fully preserved and any
    Order/Retailer Visit row that already snapshotted an old price never changes retroactively
    when a new price is set."""

    __tablename__ = "product_prices"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), index=True)
    price_list_name: Mapped[str | None] = mapped_column(String(120))
    mrp: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    ptr: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    pts: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    distributor_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    retailer_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    tax_percent: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    effective_from: Mapped[date] = mapped_column(Date, index=True)
    effective_to: Mapped[date | None] = mapped_column(Date)
    is_default: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    updated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    product: Mapped["Product"] = relationship("Product", foreign_keys="ProductPrice.product_id", viewonly=True, lazy="selectin")

    @property
    def product_name(self) -> str | None:
        return self.product.name if self.product else None

    __table_args__ = (Index("ix_product_prices_company_product_default", "company_id", "product_id", "is_default", "is_active"),)
