import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, current_user, db_session
from app.models.master_request import MasterRequestStatus, MasterRequestType
from app.models.user import User
from app.schemas.master_request import (
    MasterRequestActionResult,
    MasterRequestCreate,
    MasterRequestDetailRead,
    MasterRequestDuplicateCheck,
    MasterRequestDuplicateCheckRead,
    MasterRequestMergePayload,
    MasterRequestPage,
    MasterRequestRejectPayload,
    MasterRequestReturnPayload,
    MasterRequestStartReview,
    MasterRequestUpdate,
)
from app.services.master_request_service import (
    approve_request,
    cancel_request,
    create_request,
    duplicate_check,
    get_admin_request,
    get_my_request,
    list_admin_requests,
    list_my_requests,
    merge_request,
    recommend_request,
    reject_request,
    return_request,
    start_review,
    submit_request,
    update_request,
)

router = APIRouter(tags=["master-requests"])


@router.post(
    "/master-requests",
    response_model=MasterRequestDetailRead,
    summary="Create a master request",
    description="Create a draft request for a new doctor, retailer, hospital, competitor, or territory. Requires master_requests.create.",
)
async def create_master_request(
    data: MasterRequestCreate,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestDetailRead:
    result = await create_request(db, actor=user, data=data, request=request)
    await db.commit()
    return result


@router.post(
    "/master-requests/duplicate-check",
    response_model=MasterRequestDuplicateCheckRead,
    summary="Check request duplicates",
    description="Check for potential duplicates across official masters and pending requests before a request is submitted.",
)
async def duplicate_check_route(
    data: MasterRequestDuplicateCheck,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestDuplicateCheckRead:
    return await duplicate_check(db, actor=user, data=data)


@router.get(
    "/master-requests/my",
    response_model=MasterRequestPage,
    summary="List my master requests",
    description="List the authenticated requester's own master requests.",
)
async def my_master_requests(
    params: ListParams = Depends(),
    status: MasterRequestStatus | None = None,
    master_type: MasterRequestType | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestPage:
    return await list_my_requests(db, actor=user, page=params.page, size=params.size, search=params.search, status=status, master_type=master_type)


@router.get(
    "/master-requests/{request_id}",
    response_model=MasterRequestDetailRead,
    summary="Get a master request",
    description="Fetch one master request visible to the authenticated requester.",
)
async def my_master_request_detail(
    request_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestDetailRead:
    return await get_my_request(db, actor=user, request_id=request_id)


@router.patch(
    "/master-requests/{request_id}",
    response_model=MasterRequestDetailRead,
    summary="Update a draft or returned master request",
    description="Update only a draft or returned request owned by the authenticated requester.",
)
async def update_master_request(
    request_id: uuid.UUID,
    data: MasterRequestUpdate,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestDetailRead:
    result = await update_request(db, actor=user, request_id=request_id, data=data, request=request)
    await db.commit()
    return result


@router.post(
    "/master-requests/{request_id}/submit",
    response_model=MasterRequestActionResult,
    summary="Submit a master request",
    description="Submit a draft request for review without changing survey workflow status values.",
)
async def submit_master_request(
    request_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await submit_request(db, actor=user, request_id=request_id, request=request)
    await db.commit()
    return result


@router.post(
    "/master-requests/{request_id}/cancel",
    response_model=MasterRequestActionResult,
    summary="Cancel a master request",
    description="Cancel a draft or submitted request owned by the authenticated requester.",
)
async def cancel_master_request(
    request_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await cancel_request(db, actor=user, request_id=request_id, request=request)
    await db.commit()
    return result


@router.get(
    "/admin/master-requests",
    response_model=MasterRequestPage,
    summary="List master requests for review",
    description="List company or team-scoped requests available to reviewers, administrators, or managers with team visibility.",
)
async def admin_master_requests(
    params: ListParams = Depends(),
    status: MasterRequestStatus | None = None,
    master_type: MasterRequestType | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestPage:
    return await list_admin_requests(db, actor=user, page=params.page, size=params.size, search=params.search, status=status, master_type=master_type)


@router.get(
    "/admin/master-requests/{request_id}",
    response_model=MasterRequestDetailRead,
    summary="Get a master request for review",
    description="Fetch one master request in reviewer or manager scope with full values, comments, links, and duplicate snapshot.",
)
async def admin_master_request_detail(
    request_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestDetailRead:
    return await get_admin_request(db, actor=user, request_id=request_id)


@router.post(
    "/admin/master-requests/{request_id}/start-review",
    response_model=MasterRequestActionResult,
    summary="Move a master request into review",
    description="Assign a reviewer and move a submitted request into under_review.",
)
async def start_review_route(
    request_id: uuid.UUID,
    data: MasterRequestStartReview,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await start_review(db, actor=user, request_id=request_id, data=data, request=request)
    await db.commit()
    return result


@router.post(
    "/admin/master-requests/{request_id}/recommend",
    response_model=MasterRequestActionResult,
    summary="Recommend a master request",
    description="Allow a manager to recommend a submitted request for review.",
)
async def recommend_request_route(
    request_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await recommend_request(db, actor=user, request_id=request_id, request=request)
    await db.commit()
    return result


@router.post(
    "/admin/master-requests/{request_id}/return",
    response_model=MasterRequestActionResult,
    summary="Return a master request for revision",
    description="Return an under-review request back to the requester with comments.",
)
async def return_request_route(
    request_id: uuid.UUID,
    data: MasterRequestReturnPayload,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await return_request(db, actor=user, request_id=request_id, data=data, request=request)
    await db.commit()
    return result


@router.post(
    "/admin/master-requests/{request_id}/approve",
    response_model=MasterRequestActionResult,
    summary="Approve a master request and create an official master",
    description="Approve an under-review request, validate duplicates, and create the official master transactionally.",
)
async def approve_request_route(
    request_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await approve_request(db, actor=user, request_id=request_id, request=request)
    await db.commit()
    return result


@router.post(
    "/admin/master-requests/{request_id}/reject",
    response_model=MasterRequestActionResult,
    summary="Reject a master request",
    description="Reject an under-review request with a reason and notify the requester.",
)
async def reject_request_route(
    request_id: uuid.UUID,
    data: MasterRequestRejectPayload,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await reject_request(db, actor=user, request_id=request_id, data=data, request=request)
    await db.commit()
    return result


@router.post(
    "/admin/master-requests/{request_id}/merge",
    response_model=MasterRequestActionResult,
    summary="Merge a master request into an existing official master",
    description="Resolve a request by linking it to an existing official master instead of creating a duplicate.",
)
async def merge_request_route(
    request_id: uuid.UUID,
    data: MasterRequestMergePayload,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> MasterRequestActionResult:
    result = await merge_request(db, actor=user, request_id=request_id, data=data, request=request)
    await db.commit()
    return result
