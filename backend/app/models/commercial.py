import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class PartyMonthlyBill(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "party_monthly_bills"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    retailer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("retailers.id", ondelete="RESTRICT"), index=True)
    billing_month: Mapped[str] = mapped_column(String(7), index=True)  # YYYY-MM
    bill_number: Mapped[str] = mapped_column(String(60), index=True)
    orders_count: Mapped[int] = mapped_column(Integer, default=0)
    subtotal_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    discount_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    tax_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    balance_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    status: Mapped[str] = mapped_column(String(20), default="generated", index=True)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)

    retailer: Mapped["Retailer"] = relationship("Retailer", viewonly=True, lazy="selectin")

    @property
    def retailer_name(self) -> str | None:
        return self.retailer.name if self.retailer else None

    __table_args__ = (
        UniqueConstraint("company_id", "retailer_id", "billing_month", name="uq_party_monthly_bill_company_retailer_month"),
        Index("ix_party_monthly_bills_company_month", "company_id", "billing_month"),
    )


class MrTarget(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "mr_targets"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    target_month: Mapped[str] = mapped_column(String(7), index=True)  # YYYY-MM
    target_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    received_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    target_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    achieved_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    remarks: Mapped[str | None] = mapped_column(Text)

    user: Mapped["User"] = relationship("User", viewonly=True, lazy="selectin")
    product: Mapped["Product | None"] = relationship("Product", viewonly=True, lazy="selectin")

    @property
    def user_name(self) -> str | None:
        return self.user.name if self.user else None

    @property
    def product_name(self) -> str | None:
        return self.product.name if self.product else None

    __table_args__ = (
        Index("ix_mr_targets_company_month_user", "company_id", "target_month", "user_id"),
    )


class StockStatement(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "stock_statements"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    retailer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailers.id", ondelete="SET NULL"), index=True)
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    party_name: Mapped[str] = mapped_column(String(180))
    party_address: Mapped[str | None] = mapped_column(String(300))
    party_phone: Mapped[str | None] = mapped_column(String(60))
    party_email: Mapped[str | None] = mapped_column(String(180))
    party_gstin: Mapped[str | None] = mapped_column(String(60))
    division_name: Mapped[str | None] = mapped_column(String(120))
    period_from: Mapped[date] = mapped_column(Date, index=True)
    period_to: Mapped[date] = mapped_column(Date, index=True)
    reorder_multiplier: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("1.50"))
    notes: Mapped[str | None] = mapped_column(Text)

    items: Mapped[list["StockStatementItem"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="StockStatementItem.item_description"
    )

    __table_args__ = (
        Index("ix_stock_statements_company_period", "company_id", "period_from", "period_to"),
    )


class StockStatementItem(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "stock_statement_items"

    statement_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("stock_statements.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    item_description: Mapped[str] = mapped_column(String(180))
    pack_size: Mapped[str | None] = mapped_column(String(40))
    unit_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    opening_stock: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    purchases: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    sale_return: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    repl_in: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    total_stock: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    sales: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    purchase_return: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    repl_out: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    closing_stock: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    reorder_qty: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    scrap_qty: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    batch_number: Mapped[str | None] = mapped_column(String(60))
    expiry_qty: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    damaged_qty: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    transfer_in_qty: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    transfer_out_qty: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    adjustment_qty: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))


class StockLedgerTransaction(UUIDMixin, Base):
    __tablename__ = "stock_ledger_transactions"

    company_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    retailer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("retailers.id", ondelete="SET NULL"), index=True)
    statement_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("stock_statements.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), index=True)
    product_name: Mapped[str] = mapped_column(String(180))
    batch_number: Mapped[str | None] = mapped_column(String(60))
    transaction_type: Mapped[str] = mapped_column(String(30), index=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    unit_rate: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    source: Mapped[str] = mapped_column(String(20), default="manual")
    remarks: Mapped[str | None] = mapped_column(Text)
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    transaction_date: Mapped[date] = mapped_column(Date, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
