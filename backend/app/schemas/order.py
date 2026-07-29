import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import ORMModel

OrderStatusLiteral = Literal["confirmed", "dispatched", "delivered", "cancelled"]


class OrderItemRead(ORMModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_name: str | None = None
    quantity: Decimal
    unit_price: Decimal | None = None
    line_amount: Decimal | None = None


class OrderListItem(ORMModel):
    id: uuid.UUID
    order_reference: str
    retailer_visit_id: uuid.UUID
    retailer_id: uuid.UUID
    territory_id: uuid.UUID
    beat_id: uuid.UUID | None = None
    mr_user_id: uuid.UUID
    order_date: date
    status: str
    total_amount: Decimal | None = None
    retailer_name: str | None = None
    territory_name: str | None = None
    beat_name: str | None = None
    mr_name: str | None = None
    created_at: datetime
    updated_at: datetime


class OrderDetailRead(OrderListItem):
    remarks: str | None = None
    confirmed_at: datetime | None = None
    dispatched_at: datetime | None = None
    delivered_at: datetime | None = None
    cancelled_at: datetime | None = None
    items: list[OrderItemRead]


class OrderStatusUpdateRequest(BaseModel):
    status: OrderStatusLiteral
    remarks: str | None = None
