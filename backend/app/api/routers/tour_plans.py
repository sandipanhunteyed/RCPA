import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role, current_user, db_session, has_module_access
from app.core.security import utcnow
from app.models.tour_plan import MonthlyTourPlan, TourPlanDay
from app.models.user import RoleCode, User
from app.services.audit_service import audit


async def _require_tour_plan_module(user: User = Depends(current_user)) -> User:
    if not (has_module_access(user, "mtp") or has_module_access(user, "stp")):
        raise HTTPException(403, "Tour Plans (MTP/STP) module is not enabled in your company subscription")
    return user


router = APIRouter(prefix="/tour-plans", tags=["tour-plans"], dependencies=[Depends(_require_tour_plan_module)])


class TourPlanCreate(BaseModel):
    plan_month: str = Field(pattern=r"^\d{4}-\d{2}$")
    title: str | None = None
    user_id: uuid.UUID | None = None


class TourPlanDayCreate(BaseModel):
    plan_date: date
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    doctor_id: uuid.UUID | None = None
    retailer_id: uuid.UUID | None = None
    planned_calls: int = Field(default=0, ge=0)
    planned_visits: int = Field(default=0, ge=0)
    work_type: str = "field"
    notes: str | None = None


class TourPlanDayUpdate(BaseModel):
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    doctor_id: uuid.UUID | None = None
    retailer_id: uuid.UUID | None = None
    planned_calls: int | None = Field(default=None, ge=0)
    planned_visits: int | None = Field(default=None, ge=0)
    work_type: str | None = None
    notes: str | None = None
    execution_status: str | None = None


class TourPlanReviewRequest(BaseModel):
    status: str = Field(pattern=r"^(approved|rejected)$")
    review_notes: str | None = None


class TourPlanDayRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    tour_plan_id: uuid.UUID
    plan_date: date
    territory_id: uuid.UUID | None = None
    territory_name: str | None = None
    beat_id: uuid.UUID | None = None
    beat_name: str | None = None
    doctor_id: uuid.UUID | None = None
    doctor_name: str | None = None
    retailer_id: uuid.UUID | None = None
    retailer_name: str | None = None
    planned_calls: int
    planned_visits: int
    work_type: str
    notes: str | None = None
    execution_status: str


class MonthlyTourPlanRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    company_id: uuid.UUID
    user_id: uuid.UUID
    user_name: str | None = None
    plan_month: str
    title: str | None = None
    status: str
    submitted_at: datetime | None = None
    reviewed_by: uuid.UUID | None = None
    reviewed_at: datetime | None = None
    review_notes: str | None = None
    days: list[TourPlanDayRead] = []


def _is_manager_or_admin(user: User) -> bool:
    return bool(user.role and user.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value, RoleCode.MANAGER.value})


async def _get_plan(db: AsyncSession, user: User, plan_id: uuid.UUID) -> MonthlyTourPlan:
    plan = await db.scalar(select(MonthlyTourPlan).where(MonthlyTourPlan.id == plan_id, MonthlyTourPlan.company_id == user.company_id))
    if not plan:
        raise HTTPException(404, "Tour plan not found")
    if plan.user_id != user.id and not _is_manager_or_admin(user):
        raise HTTPException(403, "Cannot access another user's tour plan")
    return plan


@router.get("/stp/today", response_model=list[TourPlanDayRead])
async def get_today_stp(
    target_date: date | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[TourPlanDay]:
    day_date = target_date or date.today()
    rows = list(
        (
            await db.scalars(
                select(TourPlanDay)
                .join(MonthlyTourPlan, MonthlyTourPlan.id == TourPlanDay.tour_plan_id)
                .where(
                    TourPlanDay.company_id == user.company_id,
                    MonthlyTourPlan.user_id == user.id,
                    TourPlanDay.plan_date == day_date,
                )
                .order_by(TourPlanDay.created_at.asc())
            )
        ).all()
    )
    return rows


@router.get("", response_model=list[MonthlyTourPlanRead])
async def list_tour_plans(
    plan_month: str | None = None,
    status: str | None = None,
    user_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[MonthlyTourPlan]:
    stmt = select(MonthlyTourPlan).where(MonthlyTourPlan.company_id == user.company_id)
    if not _is_manager_or_admin(user):
        stmt = stmt.where(MonthlyTourPlan.user_id == user.id)
    elif user_id:
        stmt = stmt.where(MonthlyTourPlan.user_id == user_id)
    if plan_month:
        stmt = stmt.where(MonthlyTourPlan.plan_month == plan_month)
    if status:
        stmt = stmt.where(MonthlyTourPlan.status == status)
    return list((await db.scalars(stmt.order_by(MonthlyTourPlan.plan_month.desc(), MonthlyTourPlan.created_at.desc()))).all())


@router.post("", response_model=MonthlyTourPlanRead)
async def create_or_get_tour_plan(
    data: TourPlanCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MonthlyTourPlan:
    target_user_id = data.user_id if (data.user_id and _is_manager_or_admin(user)) else user.id
    existing = await db.scalar(
        select(MonthlyTourPlan).where(
            MonthlyTourPlan.company_id == user.company_id,
            MonthlyTourPlan.user_id == target_user_id,
            MonthlyTourPlan.plan_month == data.plan_month,
        )
    )
    if existing:
        return existing
    plan = MonthlyTourPlan(
        company_id=user.company_id,
        user_id=target_user_id,
        plan_month=data.plan_month,
        title=data.title or f"MTP {data.plan_month}",
        status="draft",
    )
    db.add(plan)
    await db.flush()
    await audit(db, user.company_id, user.id, "tour_plan", plan.id, "tour_plan.created", after={"plan_month": data.plan_month})
    await db.commit()
    await db.refresh(plan)
    return plan


@router.get("/{plan_id}", response_model=MonthlyTourPlanRead)
async def get_tour_plan(plan_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> MonthlyTourPlan:
    return await _get_plan(db, user, plan_id)


@router.post("/{plan_id}/days", response_model=TourPlanDayRead)
async def add_tour_plan_day(
    plan_id: uuid.UUID,
    data: TourPlanDayCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> TourPlanDay:
    plan = await _get_plan(db, user, plan_id)
    if plan.status == "approved" and not _is_manager_or_admin(user):
        raise HTTPException(409, "Approved MTP cannot be modified without manager override")
    day = TourPlanDay(
        company_id=user.company_id,
        tour_plan_id=plan.id,
        **data.model_dump(),
    )
    db.add(day)
    await db.commit()
    await db.refresh(day)
    return day


@router.patch("/{plan_id}/days/{day_id}", response_model=TourPlanDayRead)
async def update_tour_plan_day(
    plan_id: uuid.UUID,
    day_id: uuid.UUID,
    data: TourPlanDayUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> TourPlanDay:
    await _get_plan(db, user, plan_id)
    day = await db.scalar(select(TourPlanDay).where(TourPlanDay.id == day_id, TourPlanDay.tour_plan_id == plan_id, TourPlanDay.company_id == user.company_id))
    if not day:
        raise HTTPException(404, "Tour plan day not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(day, k, v)
    await db.commit()
    await db.refresh(day)
    return day


@router.delete("/{plan_id}/days/{day_id}")
async def delete_tour_plan_day(
    plan_id: uuid.UUID,
    day_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    plan = await _get_plan(db, user, plan_id)
    if plan.status == "approved" and not _is_manager_or_admin(user):
        raise HTTPException(409, "Approved MTP days cannot be deleted")
    day = await db.scalar(select(TourPlanDay).where(TourPlanDay.id == day_id, TourPlanDay.tour_plan_id == plan_id, TourPlanDay.company_id == user.company_id))
    if not day:
        raise HTTPException(404, "Tour plan day not found")
    await db.delete(day)
    await db.commit()
    return {"ok": True}


@router.post("/{plan_id}/submit", response_model=MonthlyTourPlanRead)
async def submit_tour_plan(plan_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> MonthlyTourPlan:
    plan = await _get_plan(db, user, plan_id)
    plan.status = "submitted"
    plan.submitted_at = utcnow()
    await audit(db, user.company_id, user.id, "tour_plan", plan.id, "tour_plan.submitted")
    await db.commit()
    await db.refresh(plan)
    return plan


@router.post("/{plan_id}/review", response_model=MonthlyTourPlanRead)
async def review_tour_plan(
    plan_id: uuid.UUID,
    data: TourPlanReviewRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MonthlyTourPlan:
    assert_role(user, RoleCode.ADMIN, RoleCode.MANAGER)
    plan = await _get_plan(db, user, plan_id)
    plan.status = data.status
    plan.reviewed_by = user.id
    plan.reviewed_at = utcnow()
    plan.review_notes = data.review_notes
    await audit(db, user.company_id, user.id, "tour_plan", plan.id, f"tour_plan.{data.status}", after={"review_notes": data.review_notes})
    await db.commit()
    await db.refresh(plan)
    return plan
