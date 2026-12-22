import calendar
import io
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.core.security import utcnow
from app.models.audit import AuditLog
from app.models.commercial import MrTarget, PartyMonthlyBill, StockLedgerTransaction, StockStatement, StockStatementItem
from app.models.master import Product, Retailer
from app.models.order import Order, OrderItem, OrderStatus
from app.models.reminder import ReminderAssignmentType, ReminderCategory, ReminderPriority, ReminderStatus
from app.models.user import Company, User
from app.schemas.notification import NotificationCreate
from app.schemas.reminder import ReminderAssignmentIn, ReminderCreate
from app.services.notification_service import notification_service
from app.services.product_price_service import get_active_price
from app.services.reminder_service import create_reminder
from app.schemas.commercial import (
    MrTargetCreate,
    MrTargetRead,
    MrTargetUpdate,
    PartyBillLineItem,
    PartyBillPaymentHistoryItem,
    PartyBillPaymentRequest,
    PartyBillStatement,
    PartyMonthlyBillRead,
    StockStatementCreate,
    StockStatementRead,
)

router = APIRouter(tags=["commercial"])


def _month_bounds(month_str: str) -> tuple[date, date]:
    try:
        year_s, month_s = month_str.split("-", 1)
        year, month = int(year_s), int(month_s)
        last_day = calendar.monthrange(year, month)[1]
        return date(year, month, 1), date(year, month, last_day)
    except Exception as exc:
        raise HTTPException(422, "Invalid month format. Use YYYY-MM") from exc


def _period_bounds(period_str: str) -> tuple[date, date]:
    if "W" in period_str:
        try:
            year_s, week_s = period_str.split("W", 1)
            year, week = int(year_s), int(week_s)
            return date.fromisocalendar(year, week, 1), date.fromisocalendar(year, week, 7)
        except Exception as exc:
            raise HTTPException(422, "Invalid week format. Use YYYYWww") from exc
    return _month_bounds(period_str)


async def _generate_bills_for_month(db: AsyncSession, company_id: uuid.UUID, billing_month: str) -> list[PartyMonthlyBill]:
    start_d, end_d = _month_bounds(billing_month)
    orders = list(
        (
            await db.scalars(
                select(Order).where(
                    Order.company_id == company_id,
                    Order.status != OrderStatus.CANCELLED.value,
                    or_(
                        and_(Order.order_date >= start_d, Order.order_date <= end_d),
                        and_(Order.confirmed_at.is_not(None), func.date(Order.confirmed_at) >= start_d, func.date(Order.confirmed_at) <= end_d),
                        and_(Order.delivered_at.is_not(None), func.date(Order.delivered_at) >= start_d, func.date(Order.delivered_at) <= end_d),
                    ),
                )
            )
        ).all()
    )
    grouped: dict[uuid.UUID, list[Order]] = {}
    for order in orders:
        grouped.setdefault(order.retailer_id, []).append(order)

    existing_bills = {
        b.retailer_id: b
        for b in (
            await db.scalars(
                select(PartyMonthlyBill).where(
                    PartyMonthlyBill.company_id == company_id,
                    PartyMonthlyBill.billing_month == billing_month,
                )
            )
        ).all()
    }

    existing_bill_ids = [b.id for b in existing_bills.values()]
    edited_bill_ids: set[uuid.UUID] = set()
    if existing_bill_ids:
        edited_rows = (
            await db.scalars(
                select(AuditLog.entity_id).where(
                    AuditLog.company_id == company_id,
                    AuditLog.entity_type == "party_bill",
                    AuditLog.entity_id.in_(existing_bill_ids),
                    AuditLog.action == "bill_edited",
                )
            )
        ).all()
        edited_bill_ids = {eid for eid in edited_rows if eid is not None}

    now = utcnow()
    seq = len(existing_bills) + 1
    for retailer_id, party_orders in grouped.items():
        subtotal = sum((o.subtotal_amount or o.total_amount or Decimal("0.00")) for o in party_orders)
        discount = sum((o.discount_amount or Decimal("0.00")) for o in party_orders)
        tax = sum((o.tax_amount or Decimal("0.00")) for o in party_orders)
        total = sum((o.grand_total or o.total_amount or Decimal("0.00")) for o in party_orders)

        bill = existing_bills.get(retailer_id)
        if bill is None:
            bill = PartyMonthlyBill(
                company_id=company_id,
                retailer_id=retailer_id,
                billing_month=billing_month,
                bill_number=f"BILL-{billing_month.replace('-', '')}-{seq:04d}",
                generated_at=now,
            )
            seq += 1
            db.add(bill)
        if bill.id is not None and bill.id in edited_bill_ids:
            bill.orders_count = len(party_orders)
            continue
        bill.orders_count = len(party_orders)
        bill.subtotal_amount = subtotal
        bill.discount_amount = discount
        bill.tax_amount = tax
        bill.total_amount = total
        paid_amt = bill.paid_amount or Decimal("0.00")
        bill.paid_amount = paid_amt
        bill.balance_amount = max(Decimal("0.00"), total - paid_amt)
        if paid_amt >= total and total > 0:
            bill.status = "paid"
        elif paid_amt > 0:
            bill.status = "partial"
        else:
            bill.status = "generated"
        bill.generated_at = now

    await db.commit()
    return list(
        (
            await db.scalars(
                select(PartyMonthlyBill)
                .where(PartyMonthlyBill.company_id == company_id, PartyMonthlyBill.billing_month == billing_month)
                .order_by(PartyMonthlyBill.total_amount.desc())
            )
        ).all()
    )


@router.get("/party-bills", response_model=list[PartyMonthlyBillRead])
async def list_party_bills(
    month: str = Query(default=None),
    auto_generate: bool = Query(default=True),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[PartyMonthlyBill]:
    billing_month = month or utcnow().strftime("%Y-%m")
    if auto_generate:
        return await _generate_bills_for_month(db, user.company_id, billing_month)
    _month_bounds(billing_month)
    return list(
        (
            await db.scalars(
                select(PartyMonthlyBill)
                .where(PartyMonthlyBill.company_id == user.company_id, PartyMonthlyBill.billing_month == billing_month)
                .order_by(PartyMonthlyBill.total_amount.desc())
            )
        ).all()
    )


@router.get("/party-bills/statement", response_model=list[PartyBillStatement])
async def get_party_bill_statements(
    cycle: Literal["7d", "15d", "monthly", "all"] = Query(default="monthly"),
    anchor_date: date | None = Query(default=None),
    month: str | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    retailer_id: uuid.UUID | None = Query(default=None),
    enforce_stock: bool = Query(default=False),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[PartyBillStatement]:
    today_d = anchor_date or utcnow().date()
    if date_from and date_to:
        start_d, end_d = date_from, date_to
    elif cycle == "all":
        start_d = date(2020, 1, 1)
        end_d = today_d + timedelta(days=365)
    elif cycle == "7d":
        end_d = today_d
        start_d = today_d - timedelta(days=6)
    elif cycle == "15d":
        end_d = today_d
        start_d = today_d - timedelta(days=14)
    else:
        m_str = month or today_d.strftime("%Y-%m")
        start_d, end_d = _month_bounds(m_str)

    if end_d < start_d:
        raise HTTPException(422, "date_to cannot be before date_from")

    stmt = select(Order).where(
        Order.company_id == user.company_id,
        Order.status != OrderStatus.CANCELLED.value,
        or_(
            and_(Order.order_date >= start_d, Order.order_date <= end_d),
            and_(Order.confirmed_at.is_not(None), func.date(Order.confirmed_at) >= start_d, func.date(Order.confirmed_at) <= end_d),
            and_(Order.delivered_at.is_not(None), func.date(Order.delivered_at) >= start_d, func.date(Order.delivered_at) <= end_d),
        ),
    )
    if retailer_id:
        stmt = stmt.where(Order.retailer_id == retailer_id)
    orders = list((await db.scalars(stmt.order_by(Order.order_date.asc()))).all())

    grouped: dict[uuid.UUID, list[Order]] = {}
    for o in orders:
        grouped.setdefault(o.retailer_id, []).append(o)

    m_key = (start_d if cycle == "monthly" else today_d).strftime("%Y-%m")
    await _generate_bills_for_month(db, user.company_id, m_key)
    monthly_bills_by_ret: dict[uuid.UUID, PartyMonthlyBill] = {
        b.retailer_id: b
        for b in (
            await db.scalars(
                select(PartyMonthlyBill).where(
                    PartyMonthlyBill.company_id == user.company_id,
                    PartyMonthlyBill.billing_month == m_key,
                )
            )
        ).all()
    }

    results: list[PartyBillStatement] = []
    cycle_tag = {"7d": "7D", "15d": "15D", "monthly": start_d.strftime("%Y%m"), "all": "ALL"}[cycle]
    for idx, (ret_id, party_orders) in enumerate(grouped.items(), start=1):
        ret = party_orders[0].retailer
        item_map: dict[str, dict] = {}
        subtotal = Decimal("0.00")
        discount = Decimal("0.00")
        tax = Decimal("0.00")
        grand_total = Decimal("0.00")

        for o in party_orders:
            order_items_total = Decimal("0.00")
            for it in o.items:
                p_name = it.product_name or f"Product {str(it.product_id)[:6]}"
                pack = getattr(it.product, "pack_size", None) or getattr(it.product, "unit", None) if it.product else None
                rate = it.unit_price or it.ptr_snapshot or it.pts_snapshot or it.mrp_snapshot or Decimal("0.00")
                qty = it.quantity or Decimal("0.00")
                line_disc = it.discount_amount or Decimal("0.00")
                raw_line = it.line_amount if it.line_amount is not None else (qty * rate - line_disc)
                line_tax = (raw_line * (it.tax_percent or Decimal("0.00")) / Decimal("100.00")).quantize(Decimal("0.01"))
                order_items_total += raw_line

                key = f"{it.product_id}|{rate}"
                bucket = item_map.setdefault(
                    key,
                    {
                        "product_id": it.product_id,
                        "item_description": p_name,
                        "pack_size": pack,
                        "quantity": Decimal("0.00"),
                        "unit_rate": rate,
                        "discount_amount": Decimal("0.00"),
                        "tax_amount": Decimal("0.00"),
                        "line_total": Decimal("0.00"),
                    },
                )
                bucket["quantity"] += qty
                bucket["discount_amount"] += line_disc
                bucket["tax_amount"] += line_tax
                bucket["line_total"] += raw_line + line_tax

            o_sub = o.subtotal_amount or o.total_amount or order_items_total
            o_disc = o.discount_amount or Decimal("0.00")
            o_tax = o.tax_amount or Decimal("0.00")
            o_tot = o.grand_total or o.total_amount or order_items_total
            subtotal += o_sub
            discount += o_disc
            tax += o_tax
            grand_total += o_tot

        mb = monthly_bills_by_ret.get(ret_id)
        is_edited = False
        if mb:
            is_edited = (
                await db.scalar(
                    select(AuditLog.id)
                    .where(
                        AuditLog.company_id == user.company_id,
                        AuditLog.entity_type == "party_bill",
                        AuditLog.entity_id == mb.id,
                        AuditLog.action == "bill_edited",
                    )
                    .limit(1)
                )
            ) is not None
        if mb and is_edited:
            discount = mb.discount_amount if mb.discount_amount is not None else discount
            tax = mb.tax_amount if mb.tax_amount is not None else tax
            grand_total = mb.total_amount if mb.total_amount is not None else grand_total
            paid = mb.paid_amount if mb.paid_amount is not None else Decimal("0.00")
            balance = mb.balance_amount if mb.balance_amount is not None else max(Decimal("0.00"), grand_total - paid)
            bill_no = mb.bill_number
            status = mb.status
        else:
            paid = mb.paid_amount if (mb and mb.paid_amount is not None) else Decimal("0.00")
            balance = max(Decimal("0.00"), grand_total - paid)
            bill_no = mb.bill_number if mb else f"BILL-{cycle_tag}-{idx:04d}"
            status = mb.status if mb else "generated"

        # Cross-check against the party's latest stock statement
        latest_stmt = await db.scalar(
            select(StockStatement)
            .where(
                StockStatement.company_id == user.company_id,
                StockStatement.retailer_id == ret_id,
            )
            .order_by(StockStatement.period_to.desc(), StockStatement.created_at.desc())
            .limit(1)
        )
        stock_by_product: dict[uuid.UUID, Decimal] = {}
        stock_by_name: dict[str, Decimal] = {}
        if latest_stmt:
            stmt_items = list(
                (await db.scalars(select(StockStatementItem).where(StockStatementItem.statement_id == latest_stmt.id))).all()
            )
            for si in stmt_items:
                avail_val = si.closing_stock if si.closing_stock is not None else Decimal("0.00")
                if si.product_id:
                    stock_by_product[si.product_id] = avail_val
                if si.item_description:
                    stock_by_name[si.item_description.strip().lower()] = avail_val

        stock_warnings: list[str] = []
        for v in item_map.values():
            req_qty = v["quantity"]
            prod_id = v.get("product_id")
            desc_key = (v.get("item_description") or "").strip().lower()
            avail: Decimal | None = None
            if prod_id and prod_id in stock_by_product:
                avail = stock_by_product[prod_id]
            elif desc_key and desc_key in stock_by_name:
                avail = stock_by_name[desc_key]
            elif prod_id:
                prod_obj = await db.get(Product, prod_id)
                if prod_obj and prod_obj.current_stock is not None and prod_obj.current_stock > Decimal("0.00"):
                    avail = prod_obj.current_stock

            if avail is None:
                v["available_stock"] = Decimal("0.00")
                v["stock_status"] = "insufficient_stock"
                stock_warnings.append(f"{v['item_description']}: Out of stock (0 available in Inventory)")
            elif avail <= Decimal("0.00") or avail < req_qty:
                v["available_stock"] = avail
                v["stock_status"] = "insufficient_stock"
                stock_warnings.append(f"{v['item_description']}: Ordered {req_qty}, available stock {avail}")
            else:
                v["available_stock"] = avail
                v["stock_status"] = "in_stock"

        if enforce_stock and stock_warnings:
            party_label = ret.name if ret else str(ret_id)
            raise HTTPException(
                status_code=422,
                detail=f"Cannot generate bill for {party_label} due to missing/insufficient stock: {'; '.join(stock_warnings)}",
            )

        pay_history: list[PartyBillPaymentHistoryItem] = []
        if mb:
            audits = list(
                (
                    await db.scalars(
                        select(AuditLog)
                        .where(
                            AuditLog.company_id == user.company_id,
                            AuditLog.entity_type == "party_bill",
                            AuditLog.entity_id == mb.id,
                            AuditLog.action == "payment_recorded",
                        )
                        .order_by(AuditLog.created_at.desc())
                    )
                ).all()
            )
            for a in audits:
                aft = a.after or {}
                pay_history.append(
                    PartyBillPaymentHistoryItem(
                        paid_at=str(aft.get("paid_at") or a.created_at.isoformat()),
                        amount=Decimal(str(aft.get("amount") or "0.00")),
                        notes=aft.get("notes"),
                        recorded_by=aft.get("recorded_by"),
                    )
                )
            if not pay_history and paid > Decimal("0.00"):
                pay_history.append(
                    PartyBillPaymentHistoryItem(
                        paid_at=(mb.updated_at or mb.generated_at).isoformat(),
                        amount=paid,
                        notes=mb.notes or "Payment recorded",
                        recorded_by="Admin",
                    )
                )

        results.append(
            PartyBillStatement(
                bill_id=mb.id if mb else None,
                bill_number=bill_no,
                cycle=cycle,
                period_from=start_d,
                period_to=end_d,
                retailer_id=ret_id,
                retailer_name=ret.name if ret else "Party",
                retailer_address=getattr(ret, "address", None) if ret else None,
                retailer_phone=getattr(ret, "phone", None) if ret else None,
                retailer_email=getattr(ret, "email", None) if ret else None,
                retailer_gstin=getattr(ret, "gstin", None) or getattr(ret, "gst", None) if ret else None,
                orders_count=len(party_orders),
                order_references=[o.order_reference for o in party_orders],
                subtotal_amount=subtotal,
                discount_amount=discount,
                tax_amount=tax,
                total_amount=grand_total,
                paid_amount=paid,
                balance_amount=balance,
                status=status,
                stock_warnings=stock_warnings,
                items=[PartyBillLineItem(**v) for v in item_map.values()],
                payment_history=pay_history,
            )
        )
    return results


@router.post("/party-bills/generate", response_model=list[PartyMonthlyBillRead])
async def generate_party_bills(
    month: str = Query(...),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("orders.view")),
) -> list[PartyMonthlyBill]:
    return await _generate_bills_for_month(db, user.company_id, month)


@router.post("/party-bills/{bill_id}/payment", response_model=PartyMonthlyBillRead)
async def record_party_bill_payment(
    bill_id: uuid.UUID,
    data: PartyBillPaymentRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("orders.view")),
) -> PartyMonthlyBill:
    bill = await db.scalar(
        select(PartyMonthlyBill).where(PartyMonthlyBill.id == bill_id, PartyMonthlyBill.company_id == user.company_id)
    )
    if not bill:
        raise HTTPException(404, "Bill not found")
    bill.paid_amount = (bill.paid_amount or Decimal("0.00")) + data.amount
    bill.balance_amount = max(Decimal("0.00"), bill.total_amount - bill.paid_amount)
    bill.status = "paid" if bill.balance_amount == 0 else "partial"
    if data.notes:
        bill.notes = data.notes
    db.add(
        AuditLog(
            company_id=user.company_id,
            actor_id=user.id,
            entity_type="party_bill",
            entity_id=bill.id,
            action="payment_recorded",
            after={
                "amount": str(data.amount),
                "notes": data.notes,
                "paid_at": utcnow().isoformat(),
                "recorded_by": user.name,
            },
        )
    )
    await db.commit()
    await db.refresh(bill)
    return bill


class PartyBillUpdateRequest(BaseModel):
    bill_number: str | None = Field(default=None, max_length=60)
    discount_amount: Decimal | None = Field(default=None, ge=0)
    tax_amount: Decimal | None = Field(default=None, ge=0)
    total_amount: Decimal | None = Field(default=None, ge=0)
    paid_amount: Decimal | None = Field(default=None, ge=0)
    status: Literal["generated", "partial", "paid"] | None = None
    notes: str | None = None


@router.patch("/party-bills/{bill_id}", response_model=PartyMonthlyBillRead)
async def update_party_bill(
    bill_id: uuid.UUID,
    data: PartyBillUpdateRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("orders.view")),
) -> PartyMonthlyBill:
    role_code = user.role.code if getattr(user, "role", None) else None
    if role_code not in {"admin", "super_admin"}:
        raise HTTPException(403, "Only admins can edit party bills")
    bill = await db.scalar(
        select(PartyMonthlyBill).where(PartyMonthlyBill.id == bill_id, PartyMonthlyBill.company_id == user.company_id)
    )
    if not bill:
        raise HTTPException(404, "Bill not found")
    if data.bill_number is not None and data.bill_number.strip():
        bill.bill_number = data.bill_number.strip()
    if data.discount_amount is not None:
        bill.discount_amount = data.discount_amount
    if data.tax_amount is not None:
        bill.tax_amount = data.tax_amount
    if data.total_amount is not None:
        bill.total_amount = data.total_amount
    if data.paid_amount is not None:
        bill.paid_amount = data.paid_amount
    if data.notes is not None:
        bill.notes = data.notes
    bill.balance_amount = max(Decimal("0.00"), (bill.total_amount or Decimal("0.00")) - (bill.paid_amount or Decimal("0.00")))
    if data.status is not None:
        bill.status = data.status
    elif bill.balance_amount == 0 and (bill.total_amount or Decimal("0.00")) > 0:
        bill.status = "paid"
    elif (bill.paid_amount or Decimal("0.00")) > 0:
        bill.status = "partial"
    else:
        bill.status = "generated"
    db.add(
        AuditLog(
            company_id=user.company_id,
            actor_id=user.id,
            entity_type="party_bill",
            entity_id=bill.id,
            action="bill_edited",
            after={
                "bill_number": bill.bill_number,
                "discount_amount": str(bill.discount_amount),
                "tax_amount": str(bill.tax_amount),
                "total_amount": str(bill.total_amount),
                "paid_amount": str(bill.paid_amount),
                "balance_amount": str(bill.balance_amount),
                "status": bill.status,
                "notes": bill.notes,
                "edited_by": user.name,
            },
        )
    )
    await db.commit()
    await db.refresh(bill)
    return bill


async def _sync_targets_from_orders(db: AsyncSession, company_id: uuid.UUID, targets: list[MrTarget]) -> None:
    if not targets:
        return
    months = {t.target_month for t in targets}
    orders_by_month: dict[str, list[Order]] = {}
    for m in months:
        start_d, end_d = _period_bounds(m)
        orders_by_month[m] = list(
            (
                await db.scalars(
                    select(Order).where(
                        Order.company_id == company_id,
                        Order.order_date >= start_d,
                        Order.order_date <= end_d,
                        Order.status != OrderStatus.CANCELLED.value,
                    )
                )
            ).all()
        )
    changed = False
    for t in targets:
        user_orders = [o for o in orders_by_month.get(t.target_month, []) if o.mr_user_id == t.user_id]
        if t.product_id is None:
            new_qty = sum((sum((item.quantity for item in o.items), Decimal("0.00")) for o in user_orders), Decimal("0.00"))
            new_amt = sum(((o.grand_total or o.total_amount or Decimal("0.00")) for o in user_orders), Decimal("0.00"))
        else:
            new_qty = Decimal("0.00")
            new_amt = Decimal("0.00")
            for o in user_orders:
                for item in o.items:
                    if item.product_id == t.product_id:
                        new_qty += item.quantity
                        new_amt += item.line_amount or ((item.quantity or Decimal("0.00")) * (item.unit_price or Decimal("0.00")))
        if t.received_quantity != new_qty or t.achieved_amount != new_amt:
            t.received_quantity = new_qty
            t.achieved_amount = new_amt
            changed = True
    if changed:
        await db.commit()
        for t in targets:
            await db.refresh(t)


@router.get("/mr-targets", response_model=list[MrTargetRead])
async def list_mr_targets(
    month: str | None = Query(default=None),
    user_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[MrTarget]:
    stmt = select(MrTarget).where(MrTarget.company_id == user.company_id)
    if month:
        stmt = stmt.where(MrTarget.target_month == month)
    if user_id:
        stmt = stmt.where(MrTarget.user_id == user_id)
    stmt = stmt.order_by(MrTarget.target_month.desc(), MrTarget.created_at.desc())
    targets = list((await db.scalars(stmt)).all())
    await _sync_targets_from_orders(db, user.company_id, targets)
    return targets


@router.post("/mr-targets", response_model=MrTargetRead)
async def create_mr_target(
    data: MrTargetCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> MrTarget:
    _period_bounds(data.target_month)
    target_user = await db.scalar(select(User).where(User.id == data.user_id, User.company_id == user.company_id))
    if not target_user:
        raise HTTPException(404, "User not found")
    target_amount = data.target_amount
    if data.product_id and (target_amount is None or Decimal(target_amount) == 0):
        active_price = await get_active_price(db, user.company_id, data.product_id)
        if active_price:
            unit_price = active_price.pts or active_price.ptr or active_price.retailer_price or active_price.mrp or Decimal("0")
            qty = Decimal(data.target_quantity or 0)
            target_amount = unit_price * qty if qty > 0 else unit_price
    row = MrTarget(
        company_id=user.company_id,
        user_id=data.user_id,
        product_id=data.product_id,
        target_month=data.target_month,
        target_quantity=data.target_quantity,
        received_quantity=Decimal("0.00"),
        target_amount=target_amount,
        achieved_amount=Decimal("0.00"),
        remarks=data.remarks,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    await _sync_targets_from_orders(db, user.company_id, [row])
    return row


@router.patch("/mr-targets/{target_id}", response_model=MrTargetRead)
async def update_mr_target(
    target_id: uuid.UUID,
    data: MrTargetUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> MrTarget:
    row = await db.scalar(select(MrTarget).where(MrTarget.id == target_id, MrTarget.company_id == user.company_id))
    if not row:
        raise HTTPException(404, "Target not found")
    for field in ("product_id", "target_quantity", "received_quantity", "target_amount", "achieved_amount", "remarks"):
        val = getattr(data, field)
        if val is not None:
            setattr(row, field, val)
    await db.commit()
    await db.refresh(row)
    await _sync_targets_from_orders(db, user.company_id, [row])
    return row


@router.delete("/mr-targets/{target_id}")
async def delete_mr_target(
    target_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> dict[str, bool]:
    row = await db.scalar(select(MrTarget).where(MrTarget.id == target_id, MrTarget.company_id == user.company_id))
    if not row:
        raise HTTPException(404, "Target not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}


@router.post("/mr-targets/sync-received", response_model=list[MrTargetRead])
async def sync_mr_targets_received(
    month: str = Query(...),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[MrTarget]:
    _period_bounds(month)
    targets = list(
        (
            await db.scalars(
                select(MrTarget).where(MrTarget.company_id == user.company_id, MrTarget.target_month == month)
            )
        ).all()
    )
    await _sync_targets_from_orders(db, user.company_id, targets)
    return targets


class MrTargetAutoRemindConfig(BaseModel):
    month: str | None = None
    enabled: bool = True
    frequency: Literal["daily", "weekly", "monthly"] = "weekly"
    send_now: bool = True


def _build_target_reminder_content(row: MrTarget, product_name: str) -> tuple[str, str, Decimal, Decimal]:
    tq = Decimal(row.target_quantity or 0)
    rq = Decimal(row.received_quantity or 0)
    rem_qty = max(Decimal("0"), tq - rq)
    ta = Decimal(row.target_amount or 0)
    aa = Decimal(row.achieved_amount or 0)
    rem_amt = max(Decimal("0"), ta - aa)
    if tq > 0:
        pct = (rq / tq * Decimal("100")).quantize(Decimal("0.1"))
    elif ta > 0:
        pct = (aa / ta * Decimal("100")).quantize(Decimal("0.1"))
    else:
        pct = Decimal("0.0")
    title = f"Target Reminder: {product_name} ({row.target_month})"
    message = (
        f"Period: {row.target_month} | Product: {product_name}\n"
        f"Target Qty: {tq:.2f} | Received: {rq:.2f} | Remaining to Complete: {rem_qty:.2f}\n"
        f"Target Amt: Rs. {ta:.2f} | Achieved: Rs. {aa:.2f} | Remaining Amt: Rs. {rem_amt:.2f} ({pct}% achieved)"
    )
    return title, message, rem_qty, rem_amt


async def _dispatch_target_reminder(
    db: AsyncSession,
    *,
    sender: User,
    target: MrTarget,
    product_name: str,
    recurrence_rule: str | None = None,
) -> tuple[uuid.UUID, str]:
    title, message, _, _ = _build_target_reminder_content(target, product_name)
    now = utcnow()
    reminder = await create_reminder(
        db,
        sender,
        ReminderCreate(
            title=title[:180],
            description=message,
            category=ReminderCategory.PRODUCT,
            priority=ReminderPriority.HIGH,
            start_at=now,
            due_at=now + timedelta(days=1),
            recurrence_rule=recurrence_rule,
            status=ReminderStatus.ACTIVE,
            action_url="/mr-targets",
            delivery_channels=["in_app"],
            assignments=[ReminderAssignmentIn(assignment_type=ReminderAssignmentType.USER, user_id=target.user_id)],
        ),
    )
    notif = await notification_service.create_notification(
        db,
        company_id=sender.company_id,
        payload=NotificationCreate(
            recipient_user_id=target.user_id,
            type="reminder_assigned",
            title=title[:180],
            message=message,
            severity="warning",
            entity_type="mr_target",
            entity_id=target.id,
            action_url="/mr-targets",
        ),
    )
    await notification_service.enqueue_channels(db, company_id=sender.company_id, notification=notif, user_id=target.user_id)
    await db.commit()
    return reminder.id, message


@router.post("/mr-targets/{target_id}/remind")
async def send_mr_target_reminder(
    target_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> dict:
    row = await db.scalar(select(MrTarget).where(MrTarget.id == target_id, MrTarget.company_id == user.company_id))
    if not row:
        raise HTTPException(404, "Target not found")
    mr_user = await db.scalar(select(User).where(User.id == row.user_id, User.company_id == user.company_id))
    if not mr_user:
        raise HTTPException(404, "Target employee not found")
    product_name = "All Products"
    if row.product_id:
        prod = await db.scalar(select(Product).where(Product.id == row.product_id, Product.company_id == user.company_id))
        if prod:
            product_name = prod.name
    reminder_id, message = await _dispatch_target_reminder(db, sender=user, target=row, product_name=product_name)
    return {
        "sent": True,
        "reminder_id": str(reminder_id),
        "recipient_name": mr_user.name,
        "message": message,
    }


@router.get("/mr-targets/auto-remind")
async def get_mr_target_auto_remind(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> dict:
    company = await db.scalar(select(Company).where(Company.id == user.company_id))
    flags = dict(company.feature_flags or {}) if company else {}
    cfg = dict(flags.get("mr_target_auto_remind") or {})
    return {
        "enabled": bool(cfg.get("enabled", False)),
        "frequency": cfg.get("frequency", "weekly"),
        "last_run_at": cfg.get("last_run_at"),
        "last_sent_count": int(cfg.get("last_sent_count", 0)),
    }


@router.post("/mr-targets/auto-remind")
async def configure_mr_target_auto_remind(
    payload: MrTargetAutoRemindConfig,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("attendance.manage")),
) -> dict:
    company = await db.scalar(select(Company).where(Company.id == user.company_id))
    if not company:
        raise HTTPException(404, "Company not found")
    sent_count = 0
    if payload.enabled and payload.send_now and payload.month:
        _period_bounds(payload.month)
        targets = list(
            (
                await db.scalars(
                    select(MrTarget).where(MrTarget.company_id == user.company_id, MrTarget.target_month == payload.month)
                )
            ).all()
        )
        prod_ids = [t.product_id for t in targets if t.product_id]
        prod_map = (
            {p.id: p.name for p in (await db.scalars(select(Product).where(Product.id.in_(prod_ids)))).all()}
            if prod_ids
            else {}
        )
        rule = payload.frequency.upper()
        for t in targets:
            prod_name = prod_map.get(t.product_id, "All Products") if t.product_id else "All Products"
            _, _, rem_qty, rem_amt = _build_target_reminder_content(t, prod_name)
            if rem_qty > 0 or rem_amt > 0:
                await _dispatch_target_reminder(db, sender=user, target=t, product_name=prod_name, recurrence_rule=rule)
                sent_count += 1

    flags = dict(company.feature_flags or {})
    flags["mr_target_auto_remind"] = {
        "enabled": payload.enabled,
        "frequency": payload.frequency,
        "last_run_at": utcnow().isoformat() if (payload.enabled and payload.send_now) else (flags.get("mr_target_auto_remind") or {}).get("last_run_at"),
        "last_sent_count": sent_count if (payload.enabled and payload.send_now) else int((flags.get("mr_target_auto_remind") or {}).get("last_sent_count", 0)),
    }
    company.feature_flags = flags
    await db.commit()
    return flags["mr_target_auto_remind"]


@router.get("/stock-statements", response_model=list[StockStatementRead])
async def list_stock_statements(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[StockStatement]:
    stmt = (
        select(StockStatement)
        .where(StockStatement.company_id == user.company_id)
        .order_by(StockStatement.period_to.desc(), StockStatement.created_at.desc())
    )
    return list((await db.scalars(stmt)).all())


async def _compute_order_sales_by_product(
    db: AsyncSession,
    company_id: uuid.UUID,
    retailer_id: uuid.UUID | None,
    period_from: date,
    period_to: date,
) -> dict[uuid.UUID, Decimal]:
    if not retailer_id:
        return {}
    rows = (
        await db.execute(
            select(OrderItem.product_id, OrderItem.quantity)
            .join(Order, OrderItem.order_id == Order.id)
            .where(
                Order.company_id == company_id,
                Order.retailer_id == retailer_id,
                Order.status != OrderStatus.CANCELLED,
                Order.order_date >= period_from,
                Order.order_date <= period_to,
            )
        )
    ).all()
    sales: dict[uuid.UUID, Decimal] = {}
    for prod_id, qty in rows:
        if prod_id:
            sales[prod_id] = sales.get(prod_id, Decimal("0.00")) + (qty or Decimal("0.00"))
    return sales


@router.post("/stock-statements", response_model=StockStatementRead)
async def create_stock_statement(
    data: StockStatementCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> StockStatement:
    if data.period_to < data.period_from:
        raise HTTPException(422, "period_to cannot be before period_from")

    party_name = data.party_name.strip()
    if data.retailer_id:
        ret = await db.scalar(select(Retailer).where(Retailer.id == data.retailer_id, Retailer.company_id == user.company_id))
        if not ret:
            raise HTTPException(404, "Party/Retailer not found")
        if not party_name:
            party_name = ret.name

    statement = StockStatement(
        company_id=user.company_id,
        retailer_id=data.retailer_id,
        created_by_user_id=user.id,
        party_name=party_name,
        party_address=data.party_address,
        party_phone=data.party_phone,
        party_email=data.party_email,
        party_gstin=data.party_gstin,
        division_name=data.division_name,
        period_from=data.period_from,
        period_to=data.period_to,
        reorder_multiplier=data.reorder_multiplier,
        notes=data.notes,
    )
    db.add(statement)
    await db.flush()

    items_to_create = data.items
    if not items_to_create:
        # Auto-populate from company's active products if none supplied, syncing order sales
        products = list(
            (
                await db.scalars(
                    select(Product).where(Product.company_id == user.company_id, Product.is_deleted.is_(False), Product.is_active.is_(True))
                )
            ).all()
        )
        sales_by_product = await _compute_order_sales_by_product(
            db, user.company_id, data.retailer_id, data.period_from, data.period_to
        )
        mult = data.reorder_multiplier or Decimal("1.50")
        for p in products:
            sold = sales_by_product.get(p.id, Decimal("0.00"))
            total_stock = Decimal("0.00")
            closing_stock = total_stock - sold
            reorder_qty = max(Decimal("0.00"), (sold * mult) - closing_stock)
            db.add(
                StockStatementItem(
                    statement_id=statement.id,
                    product_id=p.id,
                    item_description=p.name,
                    pack_size=getattr(p, "pack_size", None) or getattr(p, "unit", None),
                    unit_rate=getattr(p, "ptr", None) or getattr(p, "mrp", None) or Decimal("0.00"),
                    total_stock=total_stock,
                    sales=sold,
                    closing_stock=closing_stock,
                    reorder_qty=reorder_qty,
                )
            )
    else:
        mult = data.reorder_multiplier or Decimal("1.50")
        for item in items_to_create:
            total_stock = item.opening_stock + item.purchases + item.sale_return + item.repl_in
            closing_stock = total_stock - item.sales - item.purchase_return - item.repl_out
            reorder_qty = max(Decimal("0.00"), (item.sales * mult) - closing_stock)
            db.add(
                StockStatementItem(
                    statement_id=statement.id,
                    product_id=item.product_id,
                    item_description=item.item_description.strip(),
                    pack_size=item.pack_size,
                    unit_rate=item.unit_rate,
                    opening_stock=item.opening_stock,
                    purchases=item.purchases,
                    sale_return=item.sale_return,
                    repl_in=item.repl_in,
                    total_stock=total_stock,
                    sales=item.sales,
                    purchase_return=item.purchase_return,
                    repl_out=item.repl_out,
                    closing_stock=closing_stock,
                    reorder_qty=reorder_qty,
                    scrap_qty=item.scrap_qty,
                )
            )

    await db.commit()
    await db.refresh(statement)
    return statement


@router.delete("/stock-statements/{statement_id}")
async def delete_stock_statement(
    statement_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    statement = await db.scalar(
        select(StockStatement).where(
            StockStatement.id == statement_id,
            StockStatement.company_id == user.company_id,
        )
    )
    if not statement:
        raise HTTPException(404, "Stock statement not found")
    await db.delete(statement)
    await db.commit()
    return {"deleted": True}


class RetailerLiveProductRow(BaseModel):
    product_id: uuid.UUID
    product_name: str
    pack: str | None = None
    unit_rate: Decimal
    party_stock: Decimal = Decimal("0.00")
    company_current_stock: Decimal
    stock_status: str
    ordered_qty: Decimal
    ordered_value: Decimal
    suggested_reorder_qty: Decimal


class RetailerLiveInventoryStatus(BaseModel):
    retailer_id: uuid.UUID
    retailer_name: str
    phone: str | None = None
    address: str | None = None
    orders_count: int
    total_ordered_qty: Decimal
    total_ordered_value: Decimal
    due_amount: Decimal
    last_order_date: date | None = None
    items: list[RetailerLiveProductRow] = []


@router.get("/stock-statements/retailers-live", response_model=list[RetailerLiveInventoryStatus])
async def list_retailers_live_inventory(
    retailer_id: uuid.UUID | None = Query(default=None),
    period_from: date | None = Query(default=None),
    period_to: date | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[RetailerLiveInventoryStatus]:
    ret_stmt = (
        select(Retailer)
        .where(Retailer.company_id == user.company_id, Retailer.is_deleted.is_(False), Retailer.is_active.is_(True))
        .order_by(Retailer.name.asc())
    )
    if retailer_id:
        ret_stmt = ret_stmt.where(Retailer.id == retailer_id)
    retailers = list((await db.scalars(ret_stmt)).all())

    products = list(
        (
            await db.scalars(
                select(Product)
                .where(Product.company_id == user.company_id, Product.is_deleted.is_(False), Product.is_active.is_(True))
                .order_by(Product.name.asc())
            )
        ).all()
    )

    ord_stmt = select(Order).where(Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED)
    if retailer_id:
        ord_stmt = ord_stmt.where(Order.retailer_id == retailer_id)
    if period_from:
        ord_stmt = ord_stmt.where(Order.order_date >= period_from)
    if period_to:
        ord_stmt = ord_stmt.where(Order.order_date <= period_to)
    orders = list((await db.scalars(ord_stmt)).all())

    bills = list(
        (
            await db.scalars(
                select(PartyMonthlyBill).where(PartyMonthlyBill.company_id == user.company_id)
            )
        ).all()
    )
    due_by_ret: dict[uuid.UUID, Decimal] = {}
    for b in bills:
        due_by_ret[b.retailer_id] = due_by_ret.get(b.retailer_id, Decimal("0.00")) + (b.balance_amount or Decimal("0.00"))

    orders_by_ret: dict[uuid.UUID, list[Order]] = {}
    for o in orders:
        if o.retailer_id:
            orders_by_ret.setdefault(o.retailer_id, []).append(o)

    # Load per-party stock from StockLedgerTransaction (Closing = Opening + Purchases - Sales + Adjustments)
    ledger_stmt = select(StockLedgerTransaction).where(StockLedgerTransaction.company_id == user.company_id)
    if retailer_id:
        ledger_stmt = ledger_stmt.where(StockLedgerTransaction.retailer_id == retailer_id)
    else:
        ledger_stmt = ledger_stmt.where(StockLedgerTransaction.retailer_id.is_not(None))
    ledger_rows = list((await db.scalars(ledger_stmt)).all())
    ledger_summary = _compute_ledger_summary(ledger_rows)
    party_stock_by_ret_prod: dict[tuple[str, str], Decimal] = {}
    party_stock_by_ret_name: dict[tuple[str, str], Decimal] = {}
    for entry in ledger_summary:
        rid = entry.get("retailer_id")
        if not rid:
            continue
        closing = Decimal(str(entry.get("closing_stock") or 0))
        if entry.get("product_id"):
            k = (rid, str(entry["product_id"]))
            party_stock_by_ret_prod[k] = party_stock_by_ret_prod.get(k, Decimal("0.00")) + closing
        if entry.get("product_name"):
            kn = (rid, str(entry["product_name"]).strip().lower())
            party_stock_by_ret_name[kn] = party_stock_by_ret_name.get(kn, Decimal("0.00")) + closing

    # Fallback to latest StockStatementItem closing_stock per retailer if no ledger entry exists
    stmt_q = (
        select(StockStatement)
        .where(StockStatement.company_id == user.company_id, StockStatement.retailer_id.is_not(None))
        .order_by(StockStatement.period_to.desc(), StockStatement.created_at.desc())
    )
    if retailer_id:
        stmt_q = stmt_q.where(StockStatement.retailer_id == retailer_id)
    latest_stmt_by_ret: dict[uuid.UUID, StockStatement] = {}
    for st_obj in (await db.scalars(stmt_q)).all():
        if st_obj.retailer_id and st_obj.retailer_id not in latest_stmt_by_ret:
            latest_stmt_by_ret[st_obj.retailer_id] = st_obj
    stmt_ids = [s.id for s in latest_stmt_by_ret.values()]
    stmt_items_by_ret: dict[uuid.UUID, dict[str, Decimal]] = {}
    if stmt_ids:
        ret_by_stmt = {s.id: s.retailer_id for s in latest_stmt_by_ret.values() if s.retailer_id}
        for si in (await db.scalars(select(StockStatementItem).where(StockStatementItem.statement_id.in_(stmt_ids)))).all():
            rid = ret_by_stmt.get(si.statement_id)
            if not rid:
                continue
            bucket = stmt_items_by_ret.setdefault(rid, {})
            val = si.closing_stock if si.closing_stock is not None else Decimal("0.00")
            if si.product_id:
                bucket[str(si.product_id)] = val
            if si.item_description:
                bucket[si.item_description.strip().lower()] = val

    out: list[RetailerLiveInventoryStatus] = []
    for r in retailers:
        r_orders = orders_by_ret.get(r.id, [])
        qty_by_prod: dict[uuid.UUID, Decimal] = {}
        val_by_prod: dict[uuid.UUID, Decimal] = {}
        last_dt: date | None = None
        for o in r_orders:
            if o.order_date and (last_dt is None or o.order_date > last_dt):
                last_dt = o.order_date
            for it in o.items:
                if it.product_id:
                    qty_by_prod[it.product_id] = qty_by_prod.get(it.product_id, Decimal("0.00")) + (it.quantity or Decimal("0.00"))
                    val_by_prod[it.product_id] = val_by_prod.get(it.product_id, Decimal("0.00")) + (it.line_amount or ((it.quantity or Decimal("0.00")) * (it.unit_price or Decimal("0.00"))))

        rows: list[RetailerLiveProductRow] = []
        tot_qty = Decimal("0.00")
        tot_val = Decimal("0.00")
        rid_str = str(r.id)
        stmt_bucket = stmt_items_by_ret.get(r.id, {})
        for p in products:
            oq = qty_by_prod.get(p.id, Decimal("0.00"))
            ov = val_by_prod.get(p.id, Decimal("0.00"))
            rate = getattr(p, "ptr", None) or getattr(p, "mrp", None) or Decimal("0.00")
            if rate <= Decimal("0.00") and oq > Decimal("0.00"):
                rate = (ov / oq).quantize(Decimal("0.01"))
            comp_curr = p.current_stock if p.current_stock is not None else Decimal("0.00")
            reord = p.reorder_level if p.reorder_level is not None else Decimal("10.00")
            pid_str = str(p.id)
            pname_key = p.name.strip().lower()
            if (rid_str, pid_str) in party_stock_by_ret_prod:
                p_stock = party_stock_by_ret_prod[(rid_str, pid_str)]
            elif (rid_str, pname_key) in party_stock_by_ret_name:
                p_stock = party_stock_by_ret_name[(rid_str, pname_key)]
            elif pid_str in stmt_bucket:
                p_stock = stmt_bucket[pid_str]
            elif pname_key in stmt_bucket:
                p_stock = stmt_bucket[pname_key]
            else:
                p_stock = oq
            st = "out_of_stock" if p_stock <= Decimal("0.00") else ("low_stock" if p_stock < reord else "in_stock")
            tot_qty += oq
            tot_val += ov
            rows.append(
                RetailerLiveProductRow(
                    product_id=p.id,
                    product_name=p.name,
                    pack=getattr(p, "pack", None) or getattr(p, "unit_of_measure", None),
                    unit_rate=rate,
                    party_stock=p_stock.quantize(Decimal("0.01")),
                    company_current_stock=comp_curr,
                    stock_status=st,
                    ordered_qty=oq,
                    ordered_value=ov.quantize(Decimal("0.01")),
                    suggested_reorder_qty=max(Decimal("0.00"), (oq * Decimal("1.50")) - p_stock).quantize(Decimal("0.01")),
                )
            )

        out.append(
            RetailerLiveInventoryStatus(
                retailer_id=r.id,
                retailer_name=r.name,
                phone=r.phone,
                address=r.address,
                orders_count=len(r_orders),
                total_ordered_qty=tot_qty,
                total_ordered_value=tot_val.quantize(Decimal("0.01")),
                due_amount=due_by_ret.get(r.id, Decimal("0.00")).quantize(Decimal("0.01")),
                last_order_date=last_dt,
                items=rows,
            )
        )
    out.sort(key=lambda x: (0 if (x.orders_count > 0 or x.due_amount > Decimal("0.00")) else 1, -x.orders_count, x.retailer_name.lower()))
    return out


@router.post("/stock-statements/{statement_id}/sync-orders", response_model=StockStatementRead)
async def sync_stock_statement_orders(
    statement_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
):
    statement = await db.scalar(
        select(StockStatement).where(
            StockStatement.id == statement_id,
            StockStatement.company_id == user.company_id,
        )
    )
    if not statement:
        raise HTTPException(404, "Stock statement not found")
    if not statement.retailer_id:
        raise HTTPException(422, "Stock statement must be linked to a party/retailer to sync order sales")

    sales_by_product = await _compute_order_sales_by_product(
        db, user.company_id, statement.retailer_id, statement.period_from, statement.period_to
    )
    items = list(
        (await db.scalars(select(StockStatementItem).where(StockStatementItem.statement_id == statement.id))).all()
    )
    mult = statement.reorder_multiplier or Decimal("1.50")
    for item in items:
        if item.product_id:
            item.sales = sales_by_product.get(item.product_id, Decimal("0.00"))
        item.total_stock = item.opening_stock + item.purchases + item.sale_return + item.repl_in
        item.closing_stock = item.total_stock - item.sales - item.purchase_return - item.repl_out
        item.reorder_qty = max(Decimal("0.00"), (item.sales * mult) - item.closing_stock)

    await db.commit()
    await db.refresh(statement)
    return statement


class InventoryItemRead(BaseModel):
    product_id: uuid.UUID
    name: str
    sku: str | None = None
    pack: str | None = None
    unit_rate: Decimal
    opening_stock: Decimal
    purchased_stock: Decimal
    sold_qty: Decimal
    current_stock: Decimal
    reorder_level: Decimal
    stock_value: Decimal
    stock_status: str


class InventoryAdjustRequest(BaseModel):
    product_id: uuid.UUID
    action: Literal["stock_in", "set_opening", "set_reorder"] = "stock_in"
    quantity: Decimal


@router.get("/inventory", response_model=list[InventoryItemRead])
async def list_inventory(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    retailer_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[InventoryItemRead]:
    products = list(
        (
            await db.scalars(
                select(Product)
                .where(Product.company_id == user.company_id, Product.is_deleted.is_(False), Product.is_active.is_(True))
                .order_by(Product.name.asc())
            )
        ).all()
    )
    order_stmt = (
        select(OrderItem.product_id, OrderItem.quantity)
        .join(Order, OrderItem.order_id == Order.id)
        .where(Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED)
    )
    if retailer_id:
        order_stmt = order_stmt.where(Order.retailer_id == retailer_id)
    if date_from:
        order_stmt = order_stmt.where(Order.order_date >= date_from)
    if date_to:
        order_stmt = order_stmt.where(Order.order_date <= date_to)

    sold_map: dict[uuid.UUID, Decimal] = {}
    for pid, qty in (await db.execute(order_stmt)).all():
        if pid:
            sold_map[pid] = sold_map.get(pid, Decimal("0.00")) + (qty or Decimal("0.00"))

    result: list[InventoryItemRead] = []
    for p in products:
        rate = getattr(p, "ptr", None) or getattr(p, "mrp", None) or Decimal("0.00")
        curr = p.current_stock if p.current_stock is not None else Decimal("0.00")
        reord = p.reorder_level if p.reorder_level is not None else Decimal("10.00")
        if curr <= Decimal("0.00"):
            st = "out_of_stock"
        elif curr <= reord:
            st = "low_stock"
        else:
            st = "in_stock"
        result.append(
            InventoryItemRead(
                product_id=p.id,
                name=p.name,
                sku=p.sku,
                pack=getattr(p, "pack", None) or getattr(p, "unit_of_measure", None),
                unit_rate=rate,
                opening_stock=p.opening_stock or Decimal("0.00"),
                purchased_stock=p.purchased_stock or Decimal("0.00"),
                sold_qty=sold_map.get(p.id, Decimal("0.00")),
                current_stock=curr,
                reorder_level=reord,
                stock_value=(curr * rate).quantize(Decimal("0.01")),
                stock_status=st,
            )
        )
    return result


@router.post("/inventory/adjust", response_model=InventoryItemRead)
async def adjust_inventory(
    data: InventoryAdjustRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> InventoryItemRead:
    p = await db.scalar(
        select(Product).where(Product.id == data.product_id, Product.company_id == user.company_id, Product.is_deleted.is_(False))
    )
    if not p:
        raise HTTPException(404, "Product not found")
    qty = data.quantity
    if data.action == "stock_in":
        p.purchased_stock = (p.purchased_stock or Decimal("0.00")) + qty
        p.current_stock = max(Decimal("0.00"), (p.current_stock or Decimal("0.00")) + qty)
    elif data.action == "set_opening":
        old_open = p.opening_stock or Decimal("0.00")
        p.opening_stock = max(Decimal("0.00"), qty)
        p.current_stock = max(Decimal("0.00"), (p.current_stock or Decimal("0.00")) + (p.opening_stock - old_open))
    elif data.action == "set_reorder":
        p.reorder_level = max(Decimal("0.00"), qty)

    await db.commit()
    await db.refresh(p)
    rate = getattr(p, "ptr", None) or getattr(p, "mrp", None) or Decimal("0.00")
    curr = p.current_stock or Decimal("0.00")
    reord = p.reorder_level or Decimal("10.00")
    st = "out_of_stock" if curr <= Decimal("0.00") else ("low_stock" if curr <= reord else "in_stock")
    return InventoryItemRead(
        product_id=p.id,
        name=p.name,
        sku=p.sku,
        pack=getattr(p, "pack", None) or getattr(p, "unit_of_measure", None),
        unit_rate=rate,
        opening_stock=p.opening_stock or Decimal("0.00"),
        purchased_stock=p.purchased_stock or Decimal("0.00"),
        sold_qty=Decimal("0.00"),
        current_stock=curr,
        reorder_level=reord,
        stock_value=(curr * rate).quantize(Decimal("0.01")),
        stock_status=st,
    )


class InventoryUpdateRequest(BaseModel):
    opening_stock: Decimal | None = Field(default=None, ge=0)
    purchased_stock: Decimal | None = Field(default=None, ge=0)
    current_stock: Decimal | None = Field(default=None, ge=0)
    reorder_level: Decimal | None = Field(default=None, ge=0)


@router.patch("/inventory/{product_id}", response_model=InventoryItemRead)
async def update_inventory(
    product_id: uuid.UUID,
    data: InventoryUpdateRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> InventoryItemRead:
    role_code = user.role.code if getattr(user, "role", None) else None
    if role_code not in {"admin", "super_admin", "manager"}:
        raise HTTPException(403, "Only admins/managers can edit inventory")
    p = await db.scalar(
        select(Product).where(Product.id == product_id, Product.company_id == user.company_id, Product.is_deleted.is_(False))
    )
    if not p:
        raise HTTPException(404, "Product not found")
    if data.opening_stock is not None:
        p.opening_stock = max(Decimal("0.00"), data.opening_stock)
    if data.purchased_stock is not None:
        p.purchased_stock = max(Decimal("0.00"), data.purchased_stock)
    if data.current_stock is not None:
        p.current_stock = max(Decimal("0.00"), data.current_stock)
    if data.reorder_level is not None:
        p.reorder_level = max(Decimal("0.00"), data.reorder_level)
    await db.commit()
    await db.refresh(p)
    rate = getattr(p, "ptr", None) or getattr(p, "mrp", None) or Decimal("0.00")
    curr = p.current_stock or Decimal("0.00")
    reord = p.reorder_level or Decimal("10.00")
    st = "out_of_stock" if curr <= Decimal("0.00") else ("low_stock" if curr <= reord else "in_stock")
    return InventoryItemRead(
        product_id=p.id,
        name=p.name,
        sku=p.sku,
        pack=getattr(p, "pack", None) or getattr(p, "unit_of_measure", None),
        unit_rate=rate,
        opening_stock=p.opening_stock or Decimal("0.00"),
        purchased_stock=p.purchased_stock or Decimal("0.00"),
        sold_qty=Decimal("0.00"),
        current_stock=curr,
        reorder_level=reord,
        stock_value=(curr * rate).quantize(Decimal("0.01")),
        stock_status=st,
    )


# ---------------------------------------------------------------------------
# Stockist Stock Ledger & Admin OCR Review
# ---------------------------------------------------------------------------

class StockLedgerTransactionCreate(BaseModel):
    retailer_id: uuid.UUID | None = None
    statement_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    product_name: str
    batch_number: str | None = None
    transaction_type: Literal["opening", "purchase", "sale", "return", "purchase_return", "expiry", "damaged", "transfer_in", "transfer_out", "adjustment"]
    quantity: Decimal
    unit_rate: Decimal = Decimal("0.00")
    source: Literal["manual", "ocr", "order"] = "manual"
    remarks: str | None = None
    transaction_date: date | None = None


class StockLedgerConfirmBatch(BaseModel):
    retailer_id: uuid.UUID | None = None
    items: list[StockLedgerTransactionCreate] = Field(default_factory=list)


def _compute_ledger_summary(rows: list[StockLedgerTransaction]) -> list[dict]:
    buckets: dict[str, dict] = {}
    for r in rows:
        key = f"{r.retailer_id or 'company'}::{r.product_name.lower()}::{r.batch_number or ''}"
        b = buckets.setdefault(
            key,
            {
                "retailer_id": str(r.retailer_id) if r.retailer_id else None,
                "product_id": str(r.product_id) if r.product_id else None,
                "product_name": r.product_name,
                "batch_number": r.batch_number,
                "opening": 0.0,
                "purchases": 0.0,
                "sales": 0.0,
                "returns": 0.0,
                "expiry": 0.0,
                "damaged": 0.0,
                "transfers_net": 0.0,
                "adjustments": 0.0,
                "closing_stock": 0.0,
            },
        )
        q = float(r.quantity or 0)
        if r.transaction_type == "opening":
            b["opening"] += q
        elif r.transaction_type == "purchase":
            b["purchases"] += q
        elif r.transaction_type == "sale":
            b["sales"] += q
        elif r.transaction_type == "return":
            b["returns"] += q
            b["adjustments"] += q
        elif r.transaction_type == "expiry":
            b["expiry"] += q
            b["adjustments"] -= q
        elif r.transaction_type == "damaged":
            b["damaged"] += q
            b["adjustments"] -= q
        elif r.transaction_type == "transfer_in":
            b["transfers_net"] += q
            b["adjustments"] += q
        elif r.transaction_type == "transfer_out":
            b["transfers_net"] -= q
            b["adjustments"] -= q
        elif r.transaction_type == "purchase_return":
            b["adjustments"] -= q
        elif r.transaction_type == "adjustment":
            b["adjustments"] += q
        b["closing_stock"] = round(b["opening"] + b["purchases"] - b["sales"] + b["adjustments"], 2)
    return list(buckets.values())


@router.get("/stock-ledger")
async def list_stock_ledger(
    retailer_id: uuid.UUID | None = None,
    transaction_type: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    stmt = select(StockLedgerTransaction).where(StockLedgerTransaction.company_id == user.company_id)
    if retailer_id:
        stmt = stmt.where(StockLedgerTransaction.retailer_id == retailer_id)
    if transaction_type:
        stmt = stmt.where(StockLedgerTransaction.transaction_type == transaction_type)
    rows = list((await db.scalars(stmt.order_by(desc(StockLedgerTransaction.transaction_date), desc(StockLedgerTransaction.created_at)).limit(400))).all())
    summary = _compute_ledger_summary(rows)

    # Also include non-cancelled party orders as purchases when no manual purchase entry exists for that party+product
    if not transaction_type or transaction_type == "purchase":
        ord_stmt = select(Order).where(Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED)
        if retailer_id:
            ord_stmt = ord_stmt.where(Order.retailer_id == retailer_id)
        else:
            ord_stmt = ord_stmt.where(Order.retailer_id.is_not(None))
        orders = list((await db.scalars(ord_stmt)).all())
        prod_ids = {it.product_id for o in orders for it in o.items if it.product_id}
        prod_map = (
            {p.id: p for p in (await db.scalars(select(Product).where(Product.id.in_(list(prod_ids))))).all()}
            if prod_ids
            else {}
        )
        summary_by_key: dict[tuple[str, str], dict] = {}
        for b in summary:
            summary_by_key[(b.get("retailer_id") or "company", (b.get("product_name") or "").strip().lower())] = b

        order_qty_by_key: dict[tuple[str, str], dict] = {}
        for o in orders:
            if not o.retailer_id:
                continue
            rid_s = str(o.retailer_id)
            for it in o.items:
                p = prod_map.get(it.product_id) if it.product_id else None
                pname = p.name if p else (getattr(it, "product_name", None) or "Item")
                k = (rid_s, pname.strip().lower())
                entry = order_qty_by_key.setdefault(
                    k,
                    {
                        "retailer_id": rid_s,
                        "product_id": str(it.product_id) if it.product_id else None,
                        "product_name": pname,
                        "qty": 0.0,
                        "rate": float(it.unit_price or 0),
                    },
                )
                entry["qty"] += float(it.quantity or 0)
                if not entry["rate"] and it.unit_price:
                    entry["rate"] = float(it.unit_price)

        for k, odata in order_qty_by_key.items():
            if odata["qty"] <= 0:
                continue
            existing = summary_by_key.get(k)
            if existing is None:
                summary.append({
                    "retailer_id": odata["retailer_id"],
                    "product_id": odata["product_id"],
                    "product_name": odata["product_name"],
                    "batch_number": None,
                    "opening": 0.0,
                    "purchases": round(odata["qty"], 2),
                    "sales": 0.0,
                    "returns": 0.0,
                    "expiry": 0.0,
                    "damaged": 0.0,
                    "transfers_net": 0.0,
                    "adjustments": 0.0,
                    "closing_stock": round(odata["qty"], 2),
                    "unit_rate": odata["rate"],
                })
            elif existing["purchases"] == 0:
                existing["purchases"] = round(odata["qty"], 2)
                existing["closing_stock"] = round(
                    existing["opening"] + existing["purchases"] - existing["sales"] + existing["adjustments"], 2
                )
                existing["unit_rate"] = existing.get("unit_rate") or odata["rate"]

    return {
        "summary": summary,
        "transactions": [
            {
                "id": str(r.id),
                "retailer_id": str(r.retailer_id) if r.retailer_id else None,
                "product_id": str(r.product_id) if r.product_id else None,
                "product_name": r.product_name,
                "batch_number": r.batch_number,
                "transaction_type": r.transaction_type,
                "quantity": float(r.quantity or 0),
                "unit_rate": float(r.unit_rate or 0),
                "source": r.source,
                "remarks": r.remarks,
                "transaction_date": r.transaction_date.isoformat(),
            }
            for r in rows
        ],
    }


@router.post("/stock-ledger")
async def create_stock_ledger_entry(
    data: StockLedgerTransactionCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    tx = StockLedgerTransaction(
        company_id=user.company_id,
        retailer_id=data.retailer_id,
        statement_id=data.statement_id,
        product_id=data.product_id,
        product_name=data.product_name.strip(),
        batch_number=data.batch_number,
        transaction_type=data.transaction_type,
        quantity=data.quantity,
        unit_rate=data.unit_rate,
        source=data.source,
        remarks=data.remarks,
        created_by_user_id=user.id,
        transaction_date=data.transaction_date or date.today(),
        created_at=datetime.now(timezone.utc),
    )
    db.add(tx)
    await db.commit()
    await db.refresh(tx)
    return {"id": str(tx.id), "product_name": tx.product_name, "transaction_type": tx.transaction_type, "quantity": float(tx.quantity)}


@router.post("/stock-ledger/confirm-ocr")
async def confirm_ocr_stock_ledger(
    data: StockLedgerConfirmBatch,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    saved = 0
    for it in data.items:
        if it.quantity == 0 and it.transaction_type != "opening":
            continue
        tx = StockLedgerTransaction(
            company_id=user.company_id,
            retailer_id=it.retailer_id or data.retailer_id,
            product_id=it.product_id,
            product_name=it.product_name.strip(),
            batch_number=it.batch_number,
            transaction_type=it.transaction_type,
            quantity=it.quantity,
            unit_rate=it.unit_rate,
            source="ocr",
            remarks=it.remarks or "Verified from OCR upload",
            created_by_user_id=user.id,
            transaction_date=it.transaction_date or date.today(),
            created_at=datetime.now(timezone.utc),
        )
        db.add(tx)
        saved += 1
    await db.commit()
    return {"saved_count": saved}


_OCR_SKIP_RE = re.compile(
    r"(?:ITEM\s+DESCRIPTION|OPENING\s+STOCK|STOCK\s*&\s*SALES|QUANTITY|VALUE\s+IN\s+RS|GSTIN|E-?MAIL|PHONE\s*:|REORDER\s*:|TOTAL\s+STOCK|PURCHASE\s+RETURN|CLOSING\s+STOCK|^[-=_.\s]+$)",
    re.IGNORECASE,
)
_PACK_TOKEN_RE = re.compile(
    r"\b(\d+\s*['’`]?[Ss]|\d+\s*(?:GM|ML|MG|MCG|KG|LTR|G|L)\b|TUBE|BOTTLE|STRIP|VIAL|JAR|BOX|SYP)\b",
    re.IGNORECASE,
)
_PARTY_HINT_RE = re.compile(
    r"\b(AGENCY|AGENCIES|PHARMACY|MEDICAL|MEDICO|DISTRIBUTOR|DISTRIBUTORS|TRADERS|ENTERPRISE|CHEMIST|STORES|PHARMA)\b",
    re.IGNORECASE,
)


def _match_product(line_lower: str, name_part_lower: str, products: list[Product]) -> Product | None:
    for p in products:
        pn = p.name.strip().lower()
        if pn and (pn in line_lower or pn in name_part_lower):
            return p
    # Token / prefix match (e.g. "DOREMAX TAB" -> "Doremax", "ABSOLIV TAB" -> "Absoliv")
    tokens = [t for t in re.split(r"[^a-z0-9]+", name_part_lower) if len(t) >= 4]
    for p in products:
        p_tokens = [t for t in re.split(r"[^a-z0-9]+", p.name.strip().lower()) if len(t) >= 4]
        if p_tokens and any(pt == t or (len(pt) >= 5 and t.startswith(pt[:5])) for pt in p_tokens for t in tokens):
            return p
    return None


@router.post("/stock-statements/ocr-extract")
async def extract_stockist_stock_ocr(
    file: UploadFile | None = File(default=None),
    raw_text: str | None = Form(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    """Extract stock rows from uploaded image/sheet for Admin review (never auto-posted)."""
    extracted_text = (raw_text or "").strip()
    ocr_engine = "tesseract-js" if extracted_text else "fallback"
    filename = file.filename if file else "uploaded-sheet"

    if not extracted_text and file is not None:
        content = await file.read()
        if filename.lower().endswith((".xlsx", ".xlsm")):
            try:
                import openpyxl  # type: ignore

                wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
                ws = wb.active
                lines = []
                for row in ws.iter_rows(values_only=True):
                    vals = [str(c).strip() for c in row if c is not None and str(c).strip() != ""]
                    if vals:
                        lines.append(" ".join(vals))
                extracted_text = "\n".join(lines)
                ocr_engine = "openpyxl"
            except Exception:
                extracted_text = ""
        if not extracted_text:
            try:
                from PIL import Image  # type: ignore
                import pytesseract  # type: ignore

                img = Image.open(io.BytesIO(content))
                extracted_text = pytesseract.image_to_string(img)
                ocr_engine = "tesseract"
            except Exception:
                try:
                    decoded = content.decode("utf-8", errors="ignore")
                    if sum(c.isprintable() for c in decoded[:200]) > 150:
                        extracted_text = decoded
                        ocr_engine = "text"
                except Exception:
                    extracted_text = ""

    products = list(
        (await db.scalars(select(Product).where(Product.company_id == user.company_id, Product.is_deleted.is_(False)))).all()
    )
    detected_party_name: str | None = None
    detected_phone: str | None = None
    detected_gstin: str | None = None
    detected_period_from: str | None = None
    detected_period_to: str | None = None
    gst_m = re.search(r"\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z\d]{2}\b", extracted_text)
    if gst_m:
        detected_gstin = gst_m.group(0)
    phone_m = re.search(r"(?:Phone|Ph|Mob|Mobile)\s*[:.-]?\s*(\+?\d[\d\s-]{8,14}\d)", extracted_text, re.IGNORECASE)
    if phone_m:
        detected_phone = re.sub(r"\s+", "", phone_m.group(1))
    per_m = re.search(r"(\d{2}[-/]\d{2}[-/]\d{4})\s*[-–to]+\s*(\d{2}[-/]\d{2}[-/]\d{4})", extracted_text)
    if per_m:
        def _to_iso(dstr: str) -> str:
            parts = re.split(r"[-/]", dstr)
            return f"{parts[2]}-{parts[1]}-{parts[0]}" if len(parts) == 3 else dstr
        detected_period_from = _to_iso(per_m.group(1))
        detected_period_to = _to_iso(per_m.group(2))
    preview_rows: list[dict] = []

    for line in extracted_text.splitlines():
        clean = re.sub(r"\s+", " ", line).strip()
        if len(clean) < 3:
            continue
        if not detected_party_name and _PARTY_HINT_RE.search(clean) and not _PACK_TOKEN_RE.search(clean):
            detected_party_name = re.sub(r"\([^)]*\)", "", clean).strip(" :-|")
        if _OCR_SKIP_RE.search(clean):
            continue

        # Split item name + optional pack from trailing numeric columns
        pack_match = _PACK_TOKEN_RE.search(clean)
        num_tokens = re.findall(r"(?<!\d)-|\b\d+(?:\.\d+)?\b", clean[pack_match.end():] if pack_match else clean)
        # Keep only numeric values (treat '-' column placeholders as 0)
        col_nums = [0.0 if x == "-" else float(x) for x in num_tokens]
        name_part = clean[: pack_match.start()].strip() if pack_match else re.sub(r"\b\d+(?:\.\d+)?\b.*$", "", clean).strip()
        name_part = re.sub(r"^[\d.)\s-]+", "", name_part).strip()
        lower = clean.lower()
        matched_prod = _match_product(lower, name_part.lower(), products)

        if not matched_prod and not (pack_match and len(col_nums) >= 3 and len(name_part) >= 3):
            continue

        display_name = matched_prod.name if matched_prod else name_part
        pack_val = (
            pack_match.group(0).upper()
            if pack_match
            else (getattr(matched_prod, "pack", None) or getattr(matched_prod, "unit_of_measure", None) or "10'S" if matched_prod else "10'S")
        )
        batch_match = re.search(r"\b[A-Z]{1,4}\d{2,6}[A-Z0-9]*\b", clean)

        # Standard 11-col Stock & Sales Analysis order:
        # 0:Opening, 1:Purchases, 2:SaleRet, 3:ReplIn, 4:TotalStock, 5:Sales, 6:PurRet, 7:ReplOut, 8:Closing, 9:ReOrder, 10:Scrap
        opening = col_nums[0] if len(col_nums) >= 1 else 0
        purchases = col_nums[1] if len(col_nums) >= 2 else 0
        sale_ret = col_nums[2] if len(col_nums) >= 3 else 0
        repl_in = col_nums[3] if len(col_nums) >= 4 else 0
        sales = col_nums[5] if len(col_nums) >= 6 else (col_nums[1] if len(col_nums) == 2 else 0)
        pur_ret = col_nums[6] if len(col_nums) >= 7 else 0
        repl_out = col_nums[7] if len(col_nums) >= 8 else 0
        scrap = col_nums[10] if len(col_nums) >= 11 else 0

        preview_rows.append({
            "raw_line": clean,
            "product_id": str(matched_prod.id) if matched_prod else None,
            "product_name": display_name,
            "pack_size": pack_val,
            "batch_number": batch_match.group(0) if batch_match else "",
            "opening_stock": opening,
            "purchases": purchases,
            "sale_return": sale_ret,
            "repl_in": repl_in,
            "sales": sales,
            "purchase_return": pur_ret,
            "repl_out": repl_out,
            "scrap_qty": scrap,
            "transaction_type": "opening",
            "quantity": col_nums[-1] if col_nums else 0,
            "unit_rate": float(matched_prod.current_pts or matched_prod.current_ptr or 0) if matched_prod else 0.0,
            "confidence": "high" if matched_prod and col_nums else "review",
        })

    if not preview_rows:
        # Provide top company products as editable draft rows when image OCR yields no text lines
        for p in products[:10]:
            preview_rows.append({
                "raw_line": filename,
                "product_id": str(p.id),
                "product_name": p.name,
                "pack_size": getattr(p, "pack", None) or getattr(p, "unit_of_measure", None) or "10'S",
                "batch_number": "",
                "opening_stock": 0,
                "purchases": 0,
                "sale_return": 0,
                "repl_in": 0,
                "sales": 0,
                "purchase_return": 0,
                "repl_out": 0,
                "scrap_qty": 0,
                "transaction_type": "opening",
                "quantity": 0,
                "unit_rate": float(p.current_pts or p.current_ptr or 0),
                "confidence": "manual_review",
            })

    return {
        "filename": filename,
        "ocr_engine": ocr_engine,
        "detected_party_name": detected_party_name,
        "detected_phone": detected_phone,
        "detected_gstin": detected_gstin,
        "detected_period_from": detected_period_from,
        "detected_period_to": detected_period_to,
        "raw_text": extracted_text[:4000],
        "requires_review": True,
        "items": preview_rows,
    }
