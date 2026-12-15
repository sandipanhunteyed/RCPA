import uuid
from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.common import BaseRead


class ProductPriceCreate(BaseModel):
    product_id: uuid.UUID
    price_list_name: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    distributor_price: Decimal | None = None
    retailer_price: Decimal | None = None
    tax_percent: Decimal | None = None
    effective_from: date
    is_active: bool = True


class ProductPriceUpdate(BaseModel):
    price_list_name: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    distributor_price: Decimal | None = None
    retailer_price: Decimal | None = None
    tax_percent: Decimal | None = None
    effective_from: date | None = None
    is_active: bool | None = None


class ProductPriceRead(BaseRead):
    company_id: uuid.UUID
    product_id: uuid.UUID
    product_name: str | None = None
    price_list_name: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    distributor_price: Decimal | None = None
    retailer_price: Decimal | None = None
    tax_percent: Decimal | None = None
    effective_from: date
    effective_to: date | None = None
    is_default: bool
    created_by: uuid.UUID | None = None
    updated_by: uuid.UUID | None = None
