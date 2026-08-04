import uuid
from datetime import date as date_type, datetime

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.api.routers.crud_factory import crud_router
from app.models.leave import Holiday, LeaveRequest, LeaveType
from app.models.user import User
from app.repositories.base import Repository
from app.schemas.common import Page
from app.schemas.leave import (
    HolidayCreate,
    HolidayRead,
    HolidayUpdate,
    LeaveBalanceRead,
    LeaveRequestCreate,
    LeaveRequestRead,
    LeaveRequestReviewRequest,
    LeaveTypeCreate,
    LeaveTypeRead,
    LeaveTypeUpdate,
)
from app.services.leave_service import (
    approve_leave_request,
    cancel_leave_request,
    create_leave_request,
    get_leave_balance,
    list_leave_requests,
    list_my_leave_requests,
    reject_leave_request,
)

leave_type_repo = Repository(LeaveType)
holiday_repo = Repository(Holiday)

leave_types_router = crud_router("/leave-types", "leave_types", LeaveType, leave_type_repo, LeaveTypeCreate, LeaveTypeUpdate, LeaveTypeRead := __import__("app.schemas.leave", fromlist=["LeaveTypeRead"]).LeaveTypeRead)
holidays_router = crud_router("/holidays", "holidays", Holiday, holiday_repo, HolidayCreate, HolidayUpdate, HolidayRead := __import__("app.schemas.leave", fromlist=["HolidayRead"]).HolidayRead)

router = APIRouter(tags=["leave-requests"])


@router.post("/leave-requests", response_model=LeaveRequestRead)
async def create_leave_request_route(
    data: LeaveRequestCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> LeaveRequest:
    return await create_leave_request(db, user, data, request=request)


@router.get("/leave-requests/me", response_model=Page)
async def my_leave_requests_route(
    status: str | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    items, total = await list_my_leave_requests(db, user, status=status, page=page, size=size)
    return Page(items=[LeaveRequestRead.model_validate(item, from_attributes=True).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.get("/leave-requests/balance", response_model=LeaveBalanceRead)
async def leave_balance_route(
    year: int = Query(default_factory=lambda: datetime.now().year), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> LeaveBalanceRead:
    return await get_leave_balance(db, user, year)


@router.get("/leave-requests", response_model=Page)
async def list_leave_requests_route(
    user_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date_type | None = None,
    date_to: date_type | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("leave_requests.review")),
) -> Page:
    items, total = await list_leave_requests(db, user, user_id=user_id, status=status, date_from=date_from, date_to=date_to, page=page, size=size)
    return Page(items=[LeaveRequestRead.model_validate(item, from_attributes=True).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.post("/leave-requests/{request_id}/approve", response_model=LeaveRequestRead)
async def approve_leave_request_route(
    request_id: uuid.UUID, data: LeaveRequestReviewRequest, request: Request,
    db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("leave_requests.review")),
) -> LeaveRequest:
    return await approve_leave_request(db, user, request_id, data.remarks, request=request)


@router.post("/leave-requests/{request_id}/reject", response_model=LeaveRequestRead)
async def reject_leave_request_route(
    request_id: uuid.UUID, data: LeaveRequestReviewRequest, request: Request,
    db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("leave_requests.review")),
) -> LeaveRequest:
    return await reject_leave_request(db, user, request_id, data.remarks, request=request)


@router.post("/leave-requests/{request_id}/cancel", response_model=LeaveRequestRead)
async def cancel_leave_request_route(
    request_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> LeaveRequest:
    return await cancel_leave_request(db, user, request_id, request=request)
