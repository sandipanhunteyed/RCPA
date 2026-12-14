import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import db_session, require_permissions
from app.models.order import Order
from app.models.user import User
from app.schemas.common import Page
from app.schemas.order import OrderDetailRead, OrderListItem, OrderStatusUpdateRequest
from app.services.order_service import get_order_detail, list_orders, update_order_status

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("", response_model=Page)
async def list_orders_route(
    status: str | None = None,
    retailer_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    product_id: uuid.UUID | None = None,
    mr_user_id: uuid.UUID | None = None,
    date_from: date_type | None = None,
    date_to: date_type | None = None,
    search: str | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("orders.view")),
) -> Page:
    items, total = await list_orders(
        db, user, status=status, retailer_id=retailer_id, territory_id=territory_id, product_id=product_id, mr_user_id=mr_user_id,
        date_from=date_from, date_to=date_to, search=search, page=page, size=size,
    )
    return Page(items=[OrderListItem.model_validate(item).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.get("/{order_id}", response_model=OrderDetailRead)
async def get_order_route(order_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("orders.view"))) -> Order:
    return await get_order_detail(db, user, order_id)


@router.post("/{order_id}/status", response_model=OrderDetailRead)
async def update_order_status_route(
    order_id: uuid.UUID, data: OrderStatusUpdateRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("orders.manage"))
) -> Order:
    return await update_order_status(db, user, order_id, data, request=request)
