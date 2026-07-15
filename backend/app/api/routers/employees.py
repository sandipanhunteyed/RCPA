import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, current_user, db_session, require_permissions
from app.models.user import User
from app.models.workforce import EmployeeManagerAssignment, EmployeeTerritoryAssignment
from app.schemas.common import Page
from app.schemas.workforce import (
    EmployeeAssignmentsRead,
    EmployeeCreate,
    EmployeeManagerAssignmentCreate,
    EmployeeManagerAssignmentUpdate,
    EmployeeRead,
    EmployeeTerritoryAssignmentCreate,
    EmployeeTerritoryAssignmentUpdate,
    EmployeeUpdate,
)
from app.services.employee_assignment_service import list_assignments, update_manager_assignment, update_territory_assignment, set_primary_manager_assignment, set_primary_territory_assignment
from app.services.workforce_service import create_employee, get_employee, list_employees, set_employee_active, update_employee

router = APIRouter(tags=["employees"])


@router.get("/employees", response_model=Page)
async def employee_directory(
    params: ListParams = Depends(),
    role_id: uuid.UUID | None = None,
    designation_id: uuid.UUID | None = None,
    division_id: uuid.UUID | None = None,
    manager_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    zone_id: uuid.UUID | None = None,
    work_type: str | None = None,
    employment_status: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("workforce.view")),
) -> Page:
    items, total = await list_employees(
        db,
        actor=user,
        search=params.search,
        page=params.page,
        size=params.size,
        sort=params.sort,
        role_id=role_id,
        designation_id=designation_id,
        division_id=division_id,
        manager_id=manager_id,
        territory_id=territory_id,
        zone_id=zone_id,
        work_type=work_type,
        employment_status=employment_status,
        is_active=params.is_active,
    )
    return Page(items=[item.model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.post("/employees", response_model=EmployeeRead)
async def create_employee_route(data: EmployeeCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.create"))) -> EmployeeRead:
    return await create_employee(db, actor=user, data=data, request=request)


@router.get("/employees/{user_id}", response_model=EmployeeRead)
async def get_employee_route(user_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.view"))) -> EmployeeRead:
    return await get_employee(db, actor=user, user_id=user_id)


@router.patch("/employees/{user_id}", response_model=EmployeeRead)
async def update_employee_route(user_id: uuid.UUID, data: EmployeeUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.edit"))) -> EmployeeRead:
    return await update_employee(db, actor=user, user_id=user_id, data=data, request=request)


@router.post("/employees/{user_id}/activate", response_model=EmployeeRead)
async def activate_employee_route(user_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.deactivate"))) -> EmployeeRead:
    return await set_employee_active(db, actor=user, user_id=user_id, is_active=True, request=request)


@router.post("/employees/{user_id}/deactivate", response_model=EmployeeRead)
async def deactivate_employee_route(user_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.deactivate"))) -> EmployeeRead:
    return await set_employee_active(db, actor=user, user_id=user_id, is_active=False, request=request)


@router.get("/employees/{user_id}/assignments", response_model=EmployeeAssignmentsRead)
async def list_employee_assignments(user_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.view"))) -> EmployeeAssignmentsRead:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    return await list_assignments(db, actor=user, target_user=target)


@router.post("/employees/{user_id}/manager-assignments")
async def create_manager_assignment_route(user_id: uuid.UUID, data: EmployeeManagerAssignmentCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_manager"))) -> dict[str, str | None]:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    row = await set_primary_manager_assignment(db, actor=user, target_user=target, manager_id=data.manager_id, effective_from=data.effective_from, request=request)
    await db.commit()
    return {"assignment_id": str(row.id) if row else None, "manager_id": str(target.manager_id) if target.manager_id else None}


@router.post("/employees/{user_id}/territory-assignments")
async def create_territory_assignment_route(user_id: uuid.UUID, data: EmployeeTerritoryAssignmentCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_territory"))) -> dict[str, str | None]:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    row = await set_primary_territory_assignment(db, actor=user, target_user=target, territory_id=data.territory_id, effective_from=data.effective_from, request=request)
    await db.commit()
    return {"assignment_id": str(row.id) if row else None, "territory_id": str(target.territory_id) if target.territory_id else None}


@router.patch("/employee-manager-assignments/{assignment_id}")
async def patch_manager_assignment_route(assignment_id: uuid.UUID, data: EmployeeManagerAssignmentUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_manager"))) -> dict[str, str | None]:
    assignment = await db.get(EmployeeManagerAssignment, assignment_id)
    if not assignment or assignment.company_id != user.company_id:
        raise HTTPException(404, "Assignment not found")
    row = await update_manager_assignment(db, actor=user, assignment=assignment, manager_id=data.manager_id, effective_from=data.effective_from, effective_to=data.effective_to, is_active=data.is_active, request=request)
    await db.commit()
    return {"assignment_id": str(row.id) if row else None}


@router.patch("/employee-territory-assignments/{assignment_id}")
async def patch_territory_assignment_route(assignment_id: uuid.UUID, data: EmployeeTerritoryAssignmentUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_territory"))) -> dict[str, str | None]:
    assignment = await db.get(EmployeeTerritoryAssignment, assignment_id)
    if not assignment or assignment.company_id != user.company_id:
        raise HTTPException(404, "Assignment not found")
    row = await update_territory_assignment(db, actor=user, assignment=assignment, territory_id=data.territory_id, effective_from=data.effective_from, effective_to=data.effective_to, is_active=data.is_active, request=request)
    await db.commit()
    return {"assignment_id": str(row.id) if row else None}

