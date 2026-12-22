import uuid
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_module
from app.core.security import utcnow
from app.models.ta_expense import TaExpense
from app.models.user import RoleCode, User
from app.services.audit_service import audit
from app.services.notification_service import notification_service

router = APIRouter(tags=["ta-expenses"], dependencies=[Depends(require_module("ta_expenses"))])


class TaExpenseCreate(BaseModel):
    claim_date: date
    travel_mode: str = "bike"
    from_place: str | None = None
    to_place: str | None = None
    distance_km: Decimal = Decimal("0.00")
    ta_amount: Decimal = Decimal("0.00")
    da_amount: Decimal = Decimal("0.00")
    other_amount: Decimal = Decimal("0.00")
    remarks: str | None = None


class TaExpenseRead(BaseModel):
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    user_name: str | None = None
    claim_date: date
    travel_mode: str
    from_place: str | None = None
    to_place: str | None = None
    distance_km: Decimal
    ta_amount: Decimal
    da_amount: Decimal
    other_amount: Decimal
    total_amount: Decimal
    remarks: str | None = None
    status: str
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime


def _to_read(row: TaExpense) -> TaExpenseRead:
    return TaExpenseRead(
        id=row.id,
        company_id=row.company_id,
        user_id=row.user_id,
        user_name=row.user.name if row.user else None,
        claim_date=row.claim_date,
        travel_mode=row.travel_mode,
        from_place=row.from_place,
        to_place=row.to_place,
        distance_km=row.distance_km,
        ta_amount=row.ta_amount,
        da_amount=row.da_amount,
        other_amount=row.other_amount,
        total_amount=row.total_amount,
        remarks=row.remarks,
        status=row.status,
        reviewed_by_name=row.reviewed_by.name if row.reviewed_by else None,
        reviewed_at=row.reviewed_at,
        created_at=row.created_at,
    )


def _is_hr_or_manager(user: User) -> bool:
    code = user.role.code if user.role else ""
    return bool(code) and code != RoleCode.FIELD_STAFF.value


@router.get("/ta-expenses", response_model=list[TaExpenseRead])
async def list_ta_expenses(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    user_id: uuid.UUID | None = Query(default=None),
    status: str | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[TaExpenseRead]:
    stmt = select(TaExpense).where(TaExpense.company_id == user.company_id)
    if not _is_hr_or_manager(user):
        stmt = stmt.where(TaExpense.user_id == user.id)
    elif user_id:
        stmt = stmt.where(TaExpense.user_id == user_id)
    if date_from:
        stmt = stmt.where(TaExpense.claim_date >= date_from)
    if date_to:
        stmt = stmt.where(TaExpense.claim_date <= date_to)
    if status:
        stmt = stmt.where(TaExpense.status == status)
    rows = list((await db.scalars(stmt.order_by(TaExpense.claim_date.desc(), TaExpense.created_at.desc()))).all())
    return [_to_read(r) for r in rows]


@router.post("/ta-expenses", response_model=TaExpenseRead)
async def create_ta_expense(
    data: TaExpenseCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> TaExpenseRead:
    total = (data.ta_amount or Decimal("0.00")) + (data.da_amount or Decimal("0.00")) + (data.other_amount or Decimal("0.00"))
    row = TaExpense(
        company_id=user.company_id,
        user_id=user.id,
        claim_date=data.claim_date,
        travel_mode=data.travel_mode,
        from_place=data.from_place,
        to_place=data.to_place,
        distance_km=data.distance_km,
        ta_amount=data.ta_amount,
        da_amount=data.da_amount,
        other_amount=data.other_amount,
        total_amount=total,
        remarks=data.remarks,
        status="pending",
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    await audit(db, user.company_id, user.id, "ta_expense", row.id, "create", after={"claim_date": str(row.claim_date), "total_amount": str(row.total_amount), "status": row.status})
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="ta_expense_submitted",
        title=f"TA / Expense claim by {user.name}",
        message=f"{user.name} submitted TA/Expense claim for Rs. {row.total_amount} on {row.claim_date}.",
        severity="info",
        entity_type="ta_expense",
        entity_id=row.id,
        action_url="/ta-approvals",
    )
    return _to_read(row)


@router.post("/ta-expenses/{expense_id}/approve", response_model=TaExpenseRead)
async def approve_ta_expense(
    expense_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> TaExpenseRead:
    if not _is_hr_or_manager(user):
        raise HTTPException(403, "Only managers or admins can approve TA/Expenses")
    row = await db.scalar(select(TaExpense).where(TaExpense.id == expense_id, TaExpense.company_id == user.company_id))
    if not row:
        raise HTTPException(404, "TA/Expense claim not found")
    row.status = "approved"
    row.reviewed_by_user_id = user.id
    row.reviewed_at = utcnow()
    await db.commit()
    await db.refresh(row)
    await audit(db, user.company_id, user.id, "ta_expense", row.id, "approve", after={"status": "approved", "total_amount": str(row.total_amount)})
    await db.commit()
    await notification_service.safe_notify_user(
        db,
        company_id=user.company_id,
        recipient_user_id=row.user_id,
        type="ta_expense_approved",
        title="TA / Expense Claim Approved",
        message=f"Your TA/Expense claim for Rs. {row.total_amount} ({row.claim_date}) was approved by {user.name}.",
        severity="success",
        entity_type="ta_expense",
        entity_id=row.id,
        action_url="/ta-expenses",
    )
    return _to_read(row)


@router.post("/ta-expenses/{expense_id}/reject", response_model=TaExpenseRead)
async def reject_ta_expense(
    expense_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> TaExpenseRead:
    if not _is_hr_or_manager(user):
        raise HTTPException(403, "Only managers or admins can reject TA/Expenses")
    row = await db.scalar(select(TaExpense).where(TaExpense.id == expense_id, TaExpense.company_id == user.company_id))
    if not row:
        raise HTTPException(404, "TA/Expense claim not found")
    row.status = "rejected"
    row.reviewed_by_user_id = user.id
    row.reviewed_at = utcnow()
    await db.commit()
    await db.refresh(row)
    await audit(db, user.company_id, user.id, "ta_expense", row.id, "reject", after={"status": "rejected", "total_amount": str(row.total_amount)})
    await db.commit()
    await notification_service.safe_notify_user(
        db,
        company_id=user.company_id,
        recipient_user_id=row.user_id,
        type="ta_expense_rejected",
        title="TA / Expense Claim Rejected",
        message=f"Your TA/Expense claim for Rs. {row.total_amount} ({row.claim_date}) was rejected by {user.name}.",
        severity="warning",
        entity_type="ta_expense",
        entity_id=row.id,
        action_url="/ta-expenses",
    )
    return _to_read(row)
