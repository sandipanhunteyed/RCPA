import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, db_session, require_permissions
from app.models.user import User
from app.models.workforce import EmployeeManagerAssignment, EmployeeTerritoryAssignment
from app.schemas.common import Page
from app.schemas.notification import NotificationCreate
from app.schemas.workforce import (
    EmployeeAssignmentsRead,
    EmployeeCreate,
    EmployeeImportCommitResponse,
    EmployeeImportMetadataRead,
    EmployeeImportPreviewResponse,
    EmployeeManagerAssignmentCreate,
    EmployeeManagerAssignmentUpdate,
    EmployeeManagerHistoryRead,
    EmployeeRead,
    EmployeeTerritoryAssignmentCreate,
    EmployeeTerritoryAssignmentUpdate,
    EmployeeTerritoryHistoryRead,
    EmployeeUpdate,
)
from app.services.employee_assignment_service import (
    get_manager_history,
    get_territory_history,
    list_assignments,
    set_primary_manager_assignment,
    set_primary_territory_assignment,
    update_manager_assignment,
    update_territory_assignment,
)
from app.services.employee_csv_service import (
    commit_employee_import,
    employee_import_metadata,
    employee_sample_csv_response,
    export_employees_csv,
    preview_employee_import,
)
from app.services.notification_service import notification_service
from app.services.workforce_service import create_employee, get_employee, list_employees, set_employee_active, update_employee

router = APIRouter(tags=["employees"])


async def _notify_assignment_change(*, db: AsyncSession, actor: User, target: User, title: str, message: str) -> None:
    try:
        await notification_service.notify_user(
            db,
            actor=actor,
            company_id=actor.company_id,
            payload=NotificationCreate(
                recipient_user_id=target.id,
                type="manager_assignment_changed" if "manager" in title.lower() else "territory_assignment_changed",
                title=title,
                message=message,
                severity="info",
                entity_type="employee",
                entity_id=target.id,
                action_url=f"/admin/users?tab=hierarchy&user_id={target.id}",
            ),
        )
    except Exception:
        pass


@router.get("/employees", response_model=Page, summary="List employees")
async def employee_directory(
    params: ListParams = Depends(),
    role_id: uuid.UUID | None = None,
    designation_id: uuid.UUID | None = None,
    division_id: uuid.UUID | None = None,
    manager_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    zone_id: uuid.UUID | None = None,
    region_id: uuid.UUID | None = None,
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
        region_id=region_id,
        work_type=work_type,
        employment_status=employment_status,
        is_active=params.is_active,
    )
    return Page(items=[item.model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.get("/employees/sample.csv", summary="Download employee import sample CSV")
async def employee_sample(user: User = Depends(require_permissions("workforce.import"))) -> Response:
    return employee_sample_csv_response()


@router.get("/employees/import-metadata", response_model=EmployeeImportMetadataRead, summary="Get employee import metadata")
async def employee_import_meta(user: User = Depends(require_permissions("workforce.import"))) -> EmployeeImportMetadataRead:
    return EmployeeImportMetadataRead(**employee_import_metadata())


@router.post("/employees/bulk-import/preview", response_model=EmployeeImportPreviewResponse, summary="Preview employee CSV import")
async def employee_import_preview(
    request: Request,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("workforce.import")),
) -> EmployeeImportPreviewResponse:
    content = (await file.read()).decode("utf-8-sig")
    return await preview_employee_import(db, actor=user, content=content, request=request)


@router.post("/employees/bulk-import/commit", response_model=EmployeeImportCommitResponse, summary="Commit employee CSV import")
async def employee_import_commit(
    request: Request,
    preview_token: str = Form(...),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("workforce.import")),
) -> EmployeeImportCommitResponse:
    content = (await file.read()).decode("utf-8-sig")
    return await commit_employee_import(db, actor=user, content=content, preview_token=preview_token, request=request)


@router.get("/employees/export.csv", summary="Export employees as CSV")
async def employee_export(
    request: Request,
    search: str | None = None,
    role_id: uuid.UUID | None = None,
    designation_id: uuid.UUID | None = None,
    division_id: uuid.UUID | None = None,
    manager_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    zone_id: uuid.UUID | None = None,
    region_id: uuid.UUID | None = None,
    work_type: str | None = None,
    employment_status: str | None = None,
    is_active: bool | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("workforce.export")),
) -> Response:
    return await export_employees_csv(
        db,
        actor=user,
        search=search,
        role_id=role_id,
        designation_id=designation_id,
        division_id=division_id,
        manager_id=manager_id,
        territory_id=territory_id,
        zone_id=zone_id,
        region_id=region_id,
        work_type=work_type,
        employment_status=employment_status,
        is_active=is_active,
        request=request,
    )


@router.post("/employees", response_model=EmployeeRead, summary="Create employee")
async def create_employee_route(data: EmployeeCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.create"))) -> EmployeeRead:
    return await create_employee(db, actor=user, data=data, request=request)


@router.get("/employees/{user_id}", response_model=EmployeeRead, summary="Get employee")
async def get_employee_route(user_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.view"))) -> EmployeeRead:
    return await get_employee(db, actor=user, user_id=user_id)


@router.patch("/employees/{user_id}", response_model=EmployeeRead, summary="Update employee")
async def update_employee_route(user_id: uuid.UUID, data: EmployeeUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.edit"))) -> EmployeeRead:
    return await update_employee(db, actor=user, user_id=user_id, data=data, request=request)


@router.post("/employees/{user_id}/activate", response_model=EmployeeRead, summary="Activate employee account")
async def activate_employee_route(user_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.deactivate"))) -> EmployeeRead:
    return await set_employee_active(db, actor=user, user_id=user_id, is_active=True, request=request)


@router.post("/employees/{user_id}/deactivate", response_model=EmployeeRead, summary="Deactivate employee account")
async def deactivate_employee_route(user_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.deactivate"))) -> EmployeeRead:
    return await set_employee_active(db, actor=user, user_id=user_id, is_active=False, request=request)


@router.get("/employees/{user_id}/assignments", response_model=EmployeeAssignmentsRead, summary="List employee assignments")
async def list_employee_assignments(user_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.view"))) -> EmployeeAssignmentsRead:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    return await list_assignments(db, actor=user, target_user=target)


@router.get("/employees/{user_id}/manager-history", response_model=list[EmployeeManagerHistoryRead], summary="Get manager assignment history")
async def manager_history_route(user_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.view"))) -> list[EmployeeManagerHistoryRead]:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    return await get_manager_history(db, actor=user, target_user=target)


@router.get("/employees/{user_id}/territory-history", response_model=list[EmployeeTerritoryHistoryRead], summary="Get territory assignment history")
async def territory_history_route(user_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.view"))) -> list[EmployeeTerritoryHistoryRead]:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    return await get_territory_history(db, actor=user, target_user=target)


@router.post("/employees/{user_id}/manager-assignments", summary="Assign primary manager")
async def create_manager_assignment_route(user_id: uuid.UUID, data: EmployeeManagerAssignmentCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_manager"))) -> dict[str, str | None]:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    row = await set_primary_manager_assignment(db, actor=user, target_user=target, manager_id=data.manager_id, effective_from=data.effective_from, request=request)
    await db.commit()
    if row and data.manager_id:
        manager = await db.get(User, data.manager_id)
        if manager:
            await _notify_assignment_change(
                db=db,
                actor=user,
                target=target,
                title="Manager assignment updated",
                message=f"Your reporting manager has been changed to {manager.name}, effective {row.effective_from.strftime('%d %B %Y')}.",
            )
    return {"assignment_id": str(row.id) if row else None, "manager_id": str(target.manager_id) if target.manager_id else None}


@router.post("/employees/{user_id}/territory-assignments", summary="Assign primary territory")
async def create_territory_assignment_route(user_id: uuid.UUID, data: EmployeeTerritoryAssignmentCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_territory"))) -> dict[str, str | None]:
    target = await db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    row = await set_primary_territory_assignment(db, actor=user, target_user=target, territory_id=data.territory_id, effective_from=data.effective_from, request=request)
    await db.commit()
    if row and data.territory_id:
        await _notify_assignment_change(
            db=db,
            actor=user,
            target=target,
            title="Territory assignment updated",
            message=f"Your primary territory has been changed effective {row.effective_from.strftime('%d %B %Y')}.",
        )
    return {"assignment_id": str(row.id) if row else None, "territory_id": str(target.territory_id) if target.territory_id else None}


@router.patch("/employee-manager-assignments/{assignment_id}", summary="Update a manager assignment")
async def patch_manager_assignment_route(assignment_id: uuid.UUID, data: EmployeeManagerAssignmentUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_manager"))) -> dict[str, str | None]:
    assignment = await db.get(EmployeeManagerAssignment, assignment_id)
    if not assignment or assignment.company_id != user.company_id:
        raise HTTPException(404, "Assignment not found")
    row = await update_manager_assignment(db, actor=user, assignment=assignment, manager_id=data.manager_id, effective_from=data.effective_from, effective_to=data.effective_to, is_active=data.is_active, request=request)
    await db.commit()
    return {"assignment_id": str(row.id) if row else None}


@router.patch("/employee-territory-assignments/{assignment_id}", summary="Update a territory assignment")
async def patch_territory_assignment_route(assignment_id: uuid.UUID, data: EmployeeTerritoryAssignmentUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("workforce.assign_territory"))) -> dict[str, str | None]:
    assignment = await db.get(EmployeeTerritoryAssignment, assignment_id)
    if not assignment or assignment.company_id != user.company_id:
        raise HTTPException(404, "Assignment not found")
    row = await update_territory_assignment(db, actor=user, assignment=assignment, territory_id=data.territory_id, effective_from=data.effective_from, effective_to=data.effective_to, is_active=data.is_active, request=request)
    await db.commit()
    return {"assignment_id": str(row.id) if row else None}
