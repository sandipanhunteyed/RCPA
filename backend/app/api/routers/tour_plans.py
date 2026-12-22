import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role, current_user, db_session, has_module_access
from app.core.security import utcnow
from app.models.field_visits import DoctorVisit, StockistVisit
from app.models.retailer_visit import RetailerVisit
from app.models.tour_plan import MonthlyTourPlan, TourPlanDay
from app.models.user import RoleCode, User
from app.services.audit_service import audit
from app.services.hierarchy_snapshot_service import get_visible_user_ids
from app.services.notification_service import notification_service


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
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="tour_plan_submitted",
        title=f"MTP submitted by {user.name}",
        message=f"{user.name} submitted Monthly Tour Plan for {plan.plan_month}.",
        severity="info",
        entity_type="tour_plan",
        entity_id=plan.id,
        action_url="/tour-plans",
    )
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
    await notification_service.safe_notify_user(
        db,
        company_id=user.company_id,
        recipient_user_id=plan.user_id,
        type=f"tour_plan_{data.status}",
        title=f"MTP {data.status.title()} ({plan.plan_month})",
        message=f"Your Monthly Tour Plan for {plan.plan_month} was {data.status} by {user.name}.",
        severity="success" if data.status == "approved" else "warning",
        entity_type="tour_plan",
        entity_id=plan.id,
        action_url="/tour-plans",
    )
    return plan


# ---------------------------------------------------------------------------
# Tour Plan Deviation & Approval
# ---------------------------------------------------------------------------

class DeviationSubmitRequest(BaseModel):
    deviation_status: str = Field(pattern="^(missed|unplanned|approved_cancellation|rescheduled|partial_visit|completed)$")
    deviation_reason: str = Field(min_length=2)
    rescheduled_to_date: date | None = None


class DeviationReviewRequest(BaseModel):
    status: str = Field(pattern="^(approved|rejected)$")
    review_notes: str | None = None


@router.get("/deviations")
async def list_tour_plan_deviations(
    plan_month: str | None = None,
    user_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    visible_ids = await get_visible_user_ids(db, user)
    stmt = (
        select(TourPlanDay, MonthlyTourPlan)
        .join(MonthlyTourPlan, MonthlyTourPlan.id == TourPlanDay.tour_plan_id)
        .where(TourPlanDay.company_id == user.company_id)
    )
    if visible_ids is not None:
        stmt = stmt.where(MonthlyTourPlan.user_id.in_(visible_ids))
    if plan_month:
        stmt = stmt.where(MonthlyTourPlan.plan_month == plan_month)
    if user_id:
        stmt = stmt.where(MonthlyTourPlan.user_id == user_id)

    planned_rows = (await db.execute(stmt.order_by(TourPlanDay.plan_date.desc()))).all()

    dv_stmt = select(DoctorVisit).where(DoctorVisit.company_id == user.company_id)
    rv_stmt = select(RetailerVisit).where(RetailerVisit.company_id == user.company_id)
    sv_stmt = select(StockistVisit).where(StockistVisit.company_id == user.company_id)
    if visible_ids is not None:
        dv_stmt = dv_stmt.where(DoctorVisit.mr_user_id.in_(visible_ids))
        rv_stmt = rv_stmt.where(RetailerVisit.mr_user_id.in_(visible_ids))
        sv_stmt = sv_stmt.where(StockistVisit.mr_user_id.in_(visible_ids))

    doctor_visits = (await db.scalars(dv_stmt)).all()
    retailer_visits = (await db.scalars(rv_stmt)).all()
    stockist_visits = (await db.scalars(sv_stmt)).all()

    actual_by_key: dict[tuple[uuid.UUID, date], list[dict]] = {}
    for v in doctor_visits:
        actual_by_key.setdefault((v.mr_user_id, v.visit_date), []).append({"type": "doctor", "entity_id": str(v.doctor_id), "entity_name": v.doctor_name})
    for v in retailer_visits:
        actual_by_key.setdefault((v.mr_user_id, v.visit_date), []).append({"type": "chemist", "entity_id": str(v.retailer_id), "entity_name": v.retailer_name})
    for v in stockist_visits:
        actual_by_key.setdefault((v.mr_user_id, v.visit_date), []).append({"type": "stockist", "entity_id": str(v.stockist_id), "entity_name": v.stockist_name})

    today = date.today()
    items = []
    matched_keys: set[tuple[uuid.UUID, date]] = set()
    for day, plan in planned_rows:
        key = (plan.user_id, day.plan_date)
        matched_keys.add(key)
        actuals = actual_by_key.get(key, [])
        computed_status = day.deviation_status
        if computed_status in {"planned", "pending", ""} or not computed_status:
            if day.doctor_id or day.retailer_id:
                doc_hit = (not day.doctor_id) or any(a["type"] == "doctor" and a["entity_id"] == str(day.doctor_id) for a in actuals)
                ret_hit = (not day.retailer_id) or any(a["entity_id"] == str(day.retailer_id) for a in actuals)
                if doc_hit and ret_hit:
                    computed_status = "completed"
                elif actuals:
                    computed_status = "unplanned"
                else:
                    computed_status = "missed" if day.plan_date < today else "planned"
            else:
                computed_status = "completed" if actuals else ("missed" if day.plan_date < today else "planned")

        items.append({
            "day_id": str(day.id),
            "plan_id": str(plan.id),
            "plan_month": plan.plan_month,
            "user_id": str(plan.user_id),
            "user_name": plan.user_name,
            "plan_date": day.plan_date.isoformat(),
            "activity_type": day.activity_type or day.work_type,
            "planned_doctor_name": day.doctor_name,
            "planned_retailer_name": day.retailer_name,
            "planned_territory_name": day.territory_name,
            "actual_visits": actuals,
            "computed_status": computed_status,
            "deviation_reason": day.deviation_reason,
            "rescheduled_to_date": day.rescheduled_to_date.isoformat() if day.rescheduled_to_date else None,
            "deviation_approval_status": day.deviation_approval_status,
            "deviation_review_notes": day.deviation_review_notes,
        })

    unplanned_days = []
    for (uid, vdate), actuals in actual_by_key.items():
        if (uid, vdate) not in matched_keys:
            if plan_month and not vdate.isoformat().startswith(plan_month):
                continue
            unplanned_days.append({"user_id": str(uid), "visit_date": vdate.isoformat(), "actual_visits": actuals, "computed_status": "unplanned"})

    return {"items": items, "unplanned_days": unplanned_days}


@router.post("/days/{day_id}/deviation")
async def submit_tour_plan_deviation(
    day_id: uuid.UUID,
    data: DeviationSubmitRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    day = await db.get(TourPlanDay, day_id)
    if not day or day.company_id != user.company_id:
        raise HTTPException(404, "Tour plan day not found")
    day.deviation_status = data.deviation_status
    day.deviation_reason = data.deviation_reason.strip()
    day.rescheduled_to_date = data.rescheduled_to_date
    day.deviation_approval_status = "pending" if data.deviation_status != "completed" else "approved"
    await audit(db, user.company_id, user.id, "tour_plan_day", day.id, "deviation.submitted", after=data.model_dump(mode="json"))
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="tour_deviation_submitted",
        title=f"Tour Deviation submitted by {user.name}",
        message=f"{user.name} logged a {data.deviation_status} deviation for {day.plan_date}: {day.deviation_reason}",
        severity="warning",
        entity_type="tour_plan_day",
        entity_id=day.id,
        action_url="/tour-plans",
    )
    return {"id": str(day.id), "deviation_status": day.deviation_status, "deviation_approval_status": day.deviation_approval_status}


@router.post("/days/{day_id}/deviation-review")
async def review_tour_plan_deviation(
    day_id: uuid.UUID,
    data: DeviationReviewRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    assert_role(user, RoleCode.ADMIN, RoleCode.MANAGER)
    day = await db.get(TourPlanDay, day_id)
    if not day or day.company_id != user.company_id:
        raise HTTPException(404, "Tour plan day not found")
    day.deviation_approval_status = data.status
    day.deviation_reviewed_by = user.id
    day.deviation_reviewed_at = utcnow()
    day.deviation_review_notes = data.review_notes
    await audit(db, user.company_id, user.id, "tour_plan_day", day.id, f"deviation.{data.status}", after=data.model_dump(mode="json"))
    await db.commit()
    plan = await db.get(MonthlyTourPlan, day.tour_plan_id)
    if plan:
        await notification_service.safe_notify_user(
            db,
            company_id=user.company_id,
            recipient_user_id=plan.user_id,
            type=f"tour_deviation_{data.status}",
            title=f"Tour Deviation {data.status.title()}",
            message=f"Your tour deviation for {day.plan_date} was {data.status} by {user.name}.",
            severity="success" if data.status == "approved" else "warning",
            entity_type="tour_plan_day",
            entity_id=day.id,
            action_url="/tour-plans",
        )
    return {"id": str(day.id), "deviation_approval_status": day.deviation_approval_status}


@router.get("/{plan_id}", response_model=MonthlyTourPlanRead)
async def get_tour_plan(plan_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> MonthlyTourPlan:
    return await _get_plan(db, user, plan_id)
