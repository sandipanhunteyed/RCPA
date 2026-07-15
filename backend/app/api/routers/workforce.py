import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.models.user import RoleCode
from app.models.user import User
from app.schemas.workforce import HierarchyEmployeeDetail, HierarchyTreeResponse, WorkforceSummaryRead
from app.services.workforce_hierarchy_service import (
    get_workforce_hierarchy_detail,
    get_workforce_summary,
    list_workforce_hierarchy,
)

router = APIRouter(tags=["workforce"])


async def _hierarchy_actor(user: User = Depends(current_user)) -> User:
    permission_codes = {permission.code for permission in user.role.permissions}
    if user.role.code == RoleCode.SUPER_ADMIN.value or "workforce.view_hierarchy" in permission_codes:
        return user
    if user.role.code == RoleCode.FIELD_STAFF.value:
        return user
    raise HTTPException(403, "Insufficient permissions")


@router.get(
    "/workforce/hierarchy",
    response_model=HierarchyTreeResponse,
    summary="Get accessible workforce hierarchy",
    description="Returns the workforce hierarchy tree visible to the authenticated user. Super Admin and Admin users can see the company hierarchy, managers can see themselves and their descendants, and field staff are limited to their own node.",
)
async def workforce_hierarchy(
    division_id: uuid.UUID | None = None,
    designation_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    zone_id: uuid.UUID | None = None,
    region_id: uuid.UUID | None = None,
    role_id: uuid.UUID | None = None,
    employment_status: str | None = None,
    is_active: bool | None = None,
    search: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(_hierarchy_actor),
) -> HierarchyTreeResponse:
    return await list_workforce_hierarchy(
        db,
        actor=user,
        division_id=division_id,
        designation_id=designation_id,
        territory_id=territory_id,
        zone_id=zone_id,
        region_id=region_id,
        role_id=role_id,
        employment_status=employment_status,
        is_active=is_active,
        search=search,
    )


@router.get(
    "/workforce/hierarchy/{user_id}",
    response_model=HierarchyEmployeeDetail,
    summary="Get workforce hierarchy detail for one employee",
    description="Returns one employee with reporting chain, direct reports, descendants, and active plus historical manager and territory assignments.",
)
async def workforce_hierarchy_detail(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(_hierarchy_actor),
) -> HierarchyEmployeeDetail:
    return await get_workforce_hierarchy_detail(db, actor=user, user_id=user_id)


@router.get(
    "/workforce/summary",
    response_model=WorkforceSummaryRead,
    summary="Get live workforce summary",
    description="Returns live workforce totals and data-quality counts for the authenticated user's visible scope.",
)
async def workforce_summary(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("workforce.view")),
) -> WorkforceSummaryRead:
    return await get_workforce_summary(db, actor=user)
