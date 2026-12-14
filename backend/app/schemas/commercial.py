import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class PartyMonthlyBillRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    retailer_id: uuid.UUID
    retailer_name: str | None = None
    billing_month: str
    bill_number: str
    orders_count: int
    subtotal_amount: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    paid_amount: Decimal
    balance_amount: Decimal
    status: str
    generated_at: datetime
    notes: str | None = None


class PartyBillPaymentRequest(BaseModel):
    amount: Decimal = Field(gt=0)
    notes: str | None = None


class PartyBillLineItem(BaseModel):
    product_id: uuid.UUID | None = None
    item_description: str
    pack_size: str | None = None
    quantity: Decimal
    unit_rate: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    line_total: Decimal
    available_stock: Decimal | None = None
    stock_status: str = "no_stock_record"


class PartyBillPaymentHistoryItem(BaseModel):
    paid_at: str
    amount: Decimal
    notes: str | None = None
    recorded_by: str | None = None


class PartyBillStatement(BaseModel):
    bill_id: uuid.UUID | None = None
    bill_number: str
    cycle: str
    period_from: date
    period_to: date
    retailer_id: uuid.UUID
    retailer_name: str
    retailer_address: str | None = None
    retailer_phone: str | None = None
    retailer_email: str | None = None
    retailer_gstin: str | None = None
    orders_count: int
    order_references: list[str] = []
    subtotal_amount: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    paid_amount: Decimal
    balance_amount: Decimal
    status: str
    stock_warnings: list[str] = []
    items: list[PartyBillLineItem] = []
    payment_history: list[PartyBillPaymentHistoryItem] = []


class MrTargetCreate(BaseModel):
    user_id: uuid.UUID
    product_id: uuid.UUID | None = None
    target_month: str = Field(pattern=r"^(\d{4}-\d{2}|\d{4}W\d{2})$")
    target_quantity: Decimal = Field(default=Decimal("0.00"), ge=0)
    received_quantity: Decimal = Field(default=Decimal("0.00"), ge=0)
    target_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    achieved_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    remarks: str | None = None


class MrTargetUpdate(BaseModel):
    product_id: uuid.UUID | None = None
    target_quantity: Decimal | None = Field(default=None, ge=0)
    received_quantity: Decimal | None = Field(default=None, ge=0)
    target_amount: Decimal | None = Field(default=None, ge=0)
    achieved_amount: Decimal | None = Field(default=None, ge=0)
    remarks: str | None = None


class MrTargetRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    user_name: str | None = None
    product_id: uuid.UUID | None = None
    product_name: str | None = None
    target_month: str
    target_quantity: Decimal
    received_quantity: Decimal
    target_amount: Decimal
    achieved_amount: Decimal
    remarks: str | None = None


class StockStatementItemInput(BaseModel):
    product_id: uuid.UUID | None = None
    item_description: str = Field(min_length=1, max_length=180)
    pack_size: str | None = Field(default=None, max_length=40)
    unit_rate: Decimal = Field(default=Decimal("0.00"), ge=0)
    opening_stock: Decimal = Field(default=Decimal("0.00"), ge=0)
    purchases: Decimal = Field(default=Decimal("0.00"), ge=0)
    sale_return: Decimal = Field(default=Decimal("0.00"), ge=0)
    repl_in: Decimal = Field(default=Decimal("0.00"), ge=0)
    sales: Decimal = Field(default=Decimal("0.00"), ge=0)
    purchase_return: Decimal = Field(default=Decimal("0.00"), ge=0)
    repl_out: Decimal = Field(default=Decimal("0.00"), ge=0)
    scrap_qty: Decimal = Field(default=Decimal("0.00"), ge=0)


class StockStatementCreate(BaseModel):
    retailer_id: uuid.UUID | None = None
    party_name: str = Field(min_length=1, max_length=180)
    party_address: str | None = None
    party_phone: str | None = None
    party_email: str | None = None
    party_gstin: str | None = None
    division_name: str | None = None
    period_from: date
    period_to: date
    reorder_multiplier: Decimal = Field(default=Decimal("1.50"), ge=0)
    notes: str | None = None
    items: list[StockStatementItemInput] = []


class StockStatementItemRead(ORMModel):
    id: uuid.UUID
    statement_id: uuid.UUID
    product_id: uuid.UUID | None = None
    item_description: str
    pack_size: str | None = None
    unit_rate: Decimal
    opening_stock: Decimal
    purchases: Decimal
    sale_return: Decimal
    repl_in: Decimal
    total_stock: Decimal
    sales: Decimal
    purchase_return: Decimal
    repl_out: Decimal
    closing_stock: Decimal
    reorder_qty: Decimal
    scrap_qty: Decimal


class StockStatementRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    retailer_id: uuid.UUID | None = None
    party_name: str
    party_address: str | None = None
    party_phone: str | None = None
    party_email: str | None = None
    party_gstin: str | None = None
    division_name: str | None = None
    period_from: date
    period_to: date
    reorder_multiplier: Decimal
    notes: str | None = None
    created_at: datetime
    items: list[StockStatementItemRead] = []
