import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, has_permission
from app.models.audit import AuditLog
from app.models.order import Order
from app.models.retailer_visit import RetailerVisit, VisitStatus
from app.models.user import User
from app.schemas.common import Page
from app.schemas.retailer_visit import (
    RetailerVisitCreate,
    RetailerVisitDetailRead,
    RetailerVisitListItem,
    RetailerVisitUpdate,
    VisitCancelRequest,
    VisitCheckInRequest,
    VisitCheckInResponse,
    VisitCheckOutRequest,
    VisitCheckOutResponse,
    VisitSubmitResponse,
)
from app.services.device_lock_service import verify_and_bind_device_imei
from app.services.retailer_visit_service import (
    cancel_visit,
    check_in,
    check_out,
    create_visit,
    get_visit_detail,
    list_visits,
    start_visit,
    submit_visit,
    update_visit,
)

router = APIRouter(tags=["retailer-visits"])


@router.post("/retailer-visits", response_model=RetailerVisitDetailRead)
async def create_retailer_visit(
    data: RetailerVisitCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> RetailerVisit:
    if not has_permission(user, "rcpa.create", "chemist_visits.create", "survey.create"):
        raise HTTPException(403, "Insufficient permissions for Chemist Visits / RCPA")
    await verify_and_bind_device_imei(db, user, request)
    return await create_visit(db, user, data, request=request)


@router.get("/retailer-visits", response_model=Page)
async def list_retailer_visits(
    status: str | None = None,
    retailer_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    beat_id: uuid.UUID | None = None,
    mr_user_id: uuid.UUID | None = None,
    visit_date_from: date_type | None = None,
    visit_date_to: date_type | None = None,
    search: str | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    if not has_permission(user, "rcpa.view", "chemist_visits.view", "survey.view"):
        raise HTTPException(403, "Insufficient permissions for Chemist Visits / RCPA")
    items, total = await list_visits(
        db,
        user,
        status=status,
        retailer_id=retailer_id,
        territory_id=territory_id,
        beat_id=beat_id,
        mr_user_id=mr_user_id,
        visit_date_from=visit_date_from,
        visit_date_to=visit_date_to,
        search=search,
        page=page,
        size=size,
    )
    return Page(items=[RetailerVisitListItem.model_validate(item).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.get("/retailer-visits/{visit_id}", response_model=RetailerVisitDetailRead)
async def get_retailer_visit(visit_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> RetailerVisit:
    return await get_visit_detail(db, user, visit_id)


@router.patch("/retailer-visits/{visit_id}", response_model=RetailerVisitDetailRead)
async def update_retailer_visit(
    visit_id: uuid.UUID, data: RetailerVisitUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> RetailerVisit:
    return await update_visit(db, user, visit_id, data, request=request)


@router.post("/retailer-visits/{visit_id}/check-in", response_model=VisitCheckInResponse)
async def check_in_retailer_visit(
    visit_id: uuid.UUID, data: VisitCheckInRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> RetailerVisit:
    await verify_and_bind_device_imei(db, user, request)
    return await check_in(db, user, visit_id, data, request=request)


@router.post("/retailer-visits/{visit_id}/check-out", response_model=VisitCheckOutResponse)
async def check_out_retailer_visit(
    visit_id: uuid.UUID, data: VisitCheckOutRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> RetailerVisit:
    return await check_out(db, user, visit_id, data, request=request)


@router.post("/retailer-visits/{visit_id}/start", response_model=RetailerVisitDetailRead)
async def start_retailer_visit(visit_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> RetailerVisit:
    return await start_visit(db, user, visit_id, request=request)


@router.post("/retailer-visits/{visit_id}/submit", response_model=VisitSubmitResponse)
async def submit_retailer_visit(visit_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> RetailerVisit:
    return await submit_visit(db, user, visit_id, request=request)


@router.post("/retailer-visits/{visit_id}/cancel", response_model=RetailerVisitDetailRead)
async def cancel_retailer_visit(
    visit_id: uuid.UUID, data: VisitCancelRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> RetailerVisit:
    return await cancel_visit(db, user, visit_id, data, request=request)


@router.post("/retailer-visits/{visit_id}/reopen", response_model=RetailerVisitDetailRead)
async def reopen_retailer_visit(
    visit_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> RetailerVisit:
    visit = await get_visit_detail(db, user, visit_id)
    role_code = user.role.code if user.role else ""
    if role_code not in {"admin", "super_admin", "manager"}:
        raise HTTPException(403, "Only Admin or Manager can reopen a visit for editing")
    visit.status = VisitStatus.IN_PROGRESS.value
    await db.commit()
    await db.refresh(visit)
    return visit


@router.delete("/retailer-visits/{visit_id}")
async def delete_retailer_visit(
    visit_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> dict[str, bool]:
    visit = await get_visit_detail(db, user, visit_id)
    role_code = user.role.code if user.role else ""
    if visit.status == VisitStatus.SUBMITTED.value and role_code not in {"admin", "super_admin"}:
        raise HTTPException(403, "Only Admin can delete a submitted visit")
    await db.execute(update(Order).where(Order.retailer_visit_id == visit.id).values(retailer_visit_id=None))
    await db.delete(visit)
    await db.commit()
    return {"deleted": True}


@router.get("/retailer-visits/{visit_id}/audit")
async def retailer_visit_audit(visit_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    await get_visit_detail(db, user, visit_id)  # 404/403 guard before exposing the audit trail
    rows = list(
        (
            await db.scalars(
                select(AuditLog)
                .where(AuditLog.entity_type == "retailer_visit", AuditLog.entity_id == visit_id, AuditLog.company_id == user.company_id)
                .order_by(AuditLog.created_at.desc())
                .limit(100)
            )
        ).all()
    )
    items = [
        {"id": str(row.id), "action": row.action, "actor_id": str(row.actor_id) if row.actor_id else None, "before": row.before, "after": row.after, "created_at": row.created_at.isoformat()}
        for row in rows
    ]
    return Page(items=items, total=len(items), page=1, size=100)
