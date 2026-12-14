import uuid
from datetime import date as date_type
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.master import Product, Retailer
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product_price import ProductPrice
from app.models.retailer_visit import RetailerVisit
from app.models.user import RoleCode, User
from app.schemas.order import OrderStatusUpdateRequest
from app.services.audit_service import audit
from app.services.organization_service import visible_user_ids

ADMIN_ROLES = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}

# Only forward transitions are valid; delivered/cancelled are terminal.
VALID_TRANSITIONS: dict[str, set[str]] = {
    OrderStatus.PENDING.value: {OrderStatus.CONFIRMED.value, OrderStatus.CANCELLED.value},
    OrderStatus.CONFIRMED.value: {OrderStatus.DISPATCHED.value, OrderStatus.CANCELLED.value},
    OrderStatus.DISPATCHED.value: {OrderStatus.DELIVERED.value},
    OrderStatus.DELIVERED.value: set(),
    OrderStatus.CANCELLED.value: set(),
}
STATUS_TIMESTAMP_FIELD = {
    OrderStatus.CONFIRMED.value: "confirmed_at",
    OrderStatus.DISPATCHED.value: "dispatched_at",
    OrderStatus.DELIVERED.value: "delivered_at",
    OrderStatus.CANCELLED.value: "cancelled_at",
}


async def _order_reference_candidate(db: AsyncSession, company_id: uuid.UUID, now) -> str:
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start_of_month.month == 12:
        next_month = start_of_month.replace(year=start_of_month.year + 1, month=1)
    else:
        next_month = start_of_month.replace(month=start_of_month.month + 1)
    count = await db.scalar(
        select(func.count()).select_from(Order).where(Order.company_id == company_id, Order.created_at >= start_of_month, Order.created_at < next_month)
    )
    return f"ORD-{now:%Y%m}-{int(count or 0) + 1:05d}"


async def promote_visit_to_order(db: AsyncSession, actor: User, visit: RetailerVisit, request: Request | None = None) -> Order | None:
    """Auto-creates an Order from a submitted visit's product lines that have a
    retailer_order_qty > 0. Called from retailer_visit_service.submit_visit, inside the same
    transaction -- never invoked directly by an MR-facing form."""
    line_items = [item for item in visit.products if item.retailer_order_qty and item.retailer_order_qty > 0]
    if not line_items:
        return None

    order: Order | None = None
    for attempt in range(3):
        reference = await _order_reference_candidate(db, visit.company_id, utcnow())
        if attempt:
            reference = f"{reference}-{uuid.uuid4().hex[:4].upper()}"
        candidate = Order(
            company_id=visit.company_id,
            order_reference=reference,
            retailer_visit_id=visit.id,
            retailer_id=visit.retailer_id,
            territory_id=visit.territory_id,
            beat_id=visit.beat_id,
            mr_user_id=visit.mr_user_id,
            order_date=visit.visit_date,
            status=OrderStatus.PENDING.value,
        )
        savepoint = await db.begin_nested()
        db.add(candidate)
        try:
            await db.flush()
        except IntegrityError:
            await savepoint.rollback()
            continue
        await savepoint.commit()
        order = candidate
        break
    if order is None:
        raise HTTPException(409, "Could not generate a unique order reference, please retry")

    # Amounts are always computed here, server-side, from the visit-product rows' own
    # snapshotted mrp/ptr/pts (and that row's resolved ProductPrice.tax_percent, if any) --
    # never trusted from a frontend-supplied total. This is also where each OrderItem's
    # price snapshot is captured, so a later change to ProductPrice never retroactively
    # changes an already-created order.
    subtotal_amount: Decimal | None = None
    tax_amount: Decimal | None = None
    for item in line_items:
        unit_price = item.ptr if item.ptr is not None else item.mrp
        line_subtotal = (item.retailer_order_qty * unit_price) if unit_price is not None else None
        tax_percent = None
        if item.product_price_id:
            price_row = await db.get(ProductPrice, item.product_price_id)
            tax_percent = price_row.tax_percent if price_row else None
        line_tax = (line_subtotal * tax_percent / Decimal("100")) if (line_subtotal is not None and tax_percent is not None) else None
        line_amount = (line_subtotal + line_tax) if (line_subtotal is not None and line_tax is not None) else line_subtotal
        if line_subtotal is not None:
            subtotal_amount = (subtotal_amount or Decimal("0")) + line_subtotal
        if line_tax is not None:
            tax_amount = (tax_amount or Decimal("0")) + line_tax
        db.add(
            OrderItem(
                order_id=order.id, product_id=item.product_id, retailer_visit_product_id=item.id,
                quantity=item.retailer_order_qty, unit_price=unit_price, line_amount=line_amount,
                mrp_snapshot=item.mrp, ptr_snapshot=item.ptr, pts_snapshot=item.pts,
                tax_percent=tax_percent, scheme=item.scheme,
            )
        )
        prod_row = await db.get(Product, item.product_id)
        if prod_row and prod_row.current_stock is not None and prod_row.current_stock > Decimal("0"):
            prod_row.current_stock = max(Decimal("0.00"), prod_row.current_stock - item.retailer_order_qty)
    grand_total = (subtotal_amount or Decimal("0")) + (tax_amount or Decimal("0")) if (subtotal_amount is not None or tax_amount is not None) else None
    order.subtotal_amount = subtotal_amount
    order.tax_amount = tax_amount
    order.grand_total = grand_total
    order.total_amount = grand_total

    await audit(
        db, visit.company_id, actor.id, "order", order.id, "order.created",
        after={"order_reference": order.order_reference, "retailer_visit_id": str(visit.id), "line_items": len(line_items), "grand_total": str(grand_total) if grand_total is not None else None},
        request=request, entity_label=order.order_reference,
    )
    return order


async def list_orders(
    db: AsyncSession,
    actor: User,
    *,
    status: str | None,
    retailer_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    product_id: uuid.UUID | None = None,
    mr_user_id: uuid.UUID | None,
    date_from: date_type | None,
    date_to: date_type | None,
    search: str | None,
    page: int,
    size: int,
) -> tuple[list[Order], int]:
    conditions = [Order.company_id == actor.company_id]
    if actor.role.code not in ADMIN_ROLES:
        scope = await visible_user_ids(db, actor)
        if scope is not None:
            if not scope:
                return [], 0
            conditions.append(Order.mr_user_id.in_(scope))
    if status:
        conditions.append(Order.status == status)
    if retailer_id:
        conditions.append(Order.retailer_id == retailer_id)
    if territory_id:
        conditions.append(Order.territory_id == territory_id)
    if product_id:
        conditions.append(Order.id.in_(select(OrderItem.order_id).where(OrderItem.product_id == product_id)))
    if mr_user_id:
        conditions.append(Order.mr_user_id == mr_user_id)
    if date_from:
        conditions.append(Order.order_date >= date_from)
    if date_to:
        conditions.append(Order.order_date <= date_to)
    if search:
        needle = f"%{search.strip()}%"
        matching_retailer_ids = select(Retailer.id).where(Retailer.company_id == actor.company_id, Retailer.name.ilike(needle))
        matching_order_ids_by_product = (
            select(OrderItem.order_id)
            .join(Product, OrderItem.product_id == Product.id)
            .where(Product.company_id == actor.company_id, Product.name.ilike(needle))
        )
        conditions.append(
            or_(
                Order.order_reference.ilike(needle),
                Order.retailer_id.in_(matching_retailer_ids),
                Order.id.in_(matching_order_ids_by_product),
            )
        )

    total = int((await db.scalar(select(func.count()).select_from(Order).where(*conditions))) or 0)
    rows = list((await db.scalars(select(Order).where(*conditions).order_by(Order.created_at.desc()).offset((page - 1) * size).limit(size))).all())
    return rows, total


async def _ensure_order_access(db: AsyncSession, actor: User, order: Order) -> None:
    if actor.role.code in ADMIN_ROLES:
        return
    if actor.role.code == RoleCode.MANAGER.value:
        scope = await visible_user_ids(db, actor)
        if scope is None or order.mr_user_id in scope:
            return
    raise HTTPException(403, "Insufficient permissions")


async def get_order_detail(db: AsyncSession, actor: User, order_id: uuid.UUID) -> Order:
    order = await db.scalar(select(Order).where(Order.id == order_id, Order.company_id == actor.company_id))
    if not order:
        raise HTTPException(404, "Order not found")
    await _ensure_order_access(db, actor, order)
    return order


async def update_order_status(db: AsyncSession, actor: User, order_id: uuid.UUID, data: OrderStatusUpdateRequest, request: Request | None = None) -> Order:
    order = await get_order_detail(db, actor, order_id)
    allowed = VALID_TRANSITIONS.get(order.status, set())
    if data.status not in allowed:
        raise HTTPException(422, f"Cannot move an order from '{order.status}' to '{data.status}'")

    before_status = order.status
    order.status = data.status
    if data.remarks is not None:
        order.remarks = data.remarks
    timestamp_field = STATUS_TIMESTAMP_FIELD.get(data.status)
    if timestamp_field:
        setattr(order, timestamp_field, utcnow())

    await audit(db, actor.company_id, actor.id, "order", order.id, "order.status_changed", before={"status": before_status}, after={"status": order.status}, request=request, entity_label=order.order_reference)
    await db.commit()
    await db.refresh(order)
    return order
