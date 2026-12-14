import uuid
from datetime import datetime

from fastapi import HTTPException, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.security import hash_password
from app.models.master import Territory
from app.models.user import Role, User
from app.models.workforce import Designation, Division, EmployeeManagerAssignment, EmployeeTerritoryAssignment, Region, Zone
from app.schemas.notification import NotificationCreate
from app.schemas.workforce import EmployeeCreate, EmployeeRead, EmployeeUpdate
from app.services.audit_service import audit
from app.services.employee_assignment_service import set_primary_manager_assignment, set_primary_territory_assignment
from app.services.notification_service import notification_service
from app.services.organization_service import ensure_user_in_scope, scoped_user_ids


async def _safe_notify(db: AsyncSession, *, actor: User, payload: NotificationCreate) -> None:
    try:
        await notification_service.notify_user(
            db,
            company_id=actor.company_id,
            recipient_user_id=payload.recipient_user_id,
            payload=payload,
        )
    except Exception:
        pass


async def _get_role(db: AsyncSession, *, company_id: uuid.UUID, role_id: uuid.UUID) -> Role:
    role = await db.get(Role, role_id)
    if not role or role.company_id != company_id or role.is_deleted or not role.is_active:
        raise HTTPException(404, "Role not found")
    return role


async def _get_active_company_record(db: AsyncSession, model: type, *, company_id: uuid.UUID, item_id: uuid.UUID | None, label: str):
    if item_id is None:
        return None
    item = await db.get(model, item_id)
    if not item or item.company_id != company_id or item.is_deleted:
        raise HTTPException(404, f"{label} not found")
    if hasattr(item, "is_active") and not item.is_active:
        raise HTTPException(422, f"Cannot use an inactive {label.lower()}")
    return item


async def _ensure_unique_employee_code(db: AsyncSession, *, company_id: uuid.UUID, employee_code: str | None, exclude_user_id: uuid.UUID | None = None) -> None:
    if not employee_code:
        return
    stmt = select(User).where(User.company_id == company_id, User.employee_code == employee_code, User.is_deleted.is_(False))
    if exclude_user_id:
        stmt = stmt.where(User.id != exclude_user_id)
    if await db.scalar(stmt):
        raise HTTPException(422, f"Employee code {employee_code} already exists")


async def _ensure_unique_email(db: AsyncSession, *, email: str | None, exclude_user_id: uuid.UUID | None = None) -> None:
    if not email:
        return
    stmt = select(User).where(User.email == email, User.is_deleted.is_(False))
    if exclude_user_id:
        stmt = stmt.where(User.id != exclude_user_id)
    if await db.scalar(stmt):
        raise HTTPException(422, f"An account with email {email} already exists")


async def _validate_employee_links(db: AsyncSession, *, company_id: uuid.UUID, data: EmployeeCreate | EmployeeUpdate) -> None:
    if data.role_id is not None:
        await _get_role(db, company_id=company_id, role_id=data.role_id)
    await _get_active_company_record(db, Division, company_id=company_id, item_id=data.division_id, label="Division")
    await _get_active_company_record(db, Designation, company_id=company_id, item_id=data.designation_id, label="Designation")


def _employee_base_snapshot(user: User) -> dict[str, object | None]:
    return {
        "employee_code": user.employee_code,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "role_id": str(user.role_id) if user.role_id else None,
        "division_id": str(user.division_id) if user.division_id else None,
        "designation_id": str(user.designation_id) if user.designation_id else None,
        "manager_id": str(user.manager_id) if user.manager_id else None,
        "territory_id": str(user.territory_id) if user.territory_id else None,
        "work_type": user.work_type,
        "joining_date": user.joining_date.isoformat() if user.joining_date else None,
        "employment_status": user.employment_status,
        "is_active": user.is_active,
    }


async def _employee_read(db: AsyncSession, user: User) -> EmployeeRead:
    manager = await db.get(User, user.manager_id) if user.manager_id else None
    territory = await db.get(Territory, user.territory_id) if user.territory_id else None
    division = await db.get(Division, user.division_id) if user.division_id else None
    designation = await db.get(Designation, user.designation_id) if user.designation_id else None
    zone = await db.get(Zone, territory.zone_id) if territory and territory.zone_id else None
    region = await db.get(Region, territory.region_id) if territory and territory.region_id else None
    role = user.role if getattr(user, "role", None) else await db.get(Role, user.role_id)
    return EmployeeRead(
        id=user.id,
        company_id=user.company_id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        role_id=user.role_id,
        role_name=role.name if role else None,
        role_code=role.code if role else None,
        territory_id=user.territory_id,
        territory_name=territory.name if territory else None,
        zone_id=territory.zone_id if territory else None,
        zone_name=zone.name if zone else territory.zone if territory else None,
        region_id=territory.region_id if territory else None,
        region_name=region.name if region else territory.region if territory else None,
        manager_id=user.manager_id,
        manager_name=manager.name if manager else None,
        employee_code=user.employee_code,
        designation_id=user.designation_id,
        designation_name=designation.name if designation else None,
        division_id=user.division_id,
        division_name=division.name if division else None,
        work_type=user.work_type,
        joining_date=user.joining_date,
        employment_status=user.employment_status,
        is_active=user.is_active,
        is_deleted=user.is_deleted,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


async def list_employees(
    db: AsyncSession,
    *,
    actor: User,
    search: str | None,
    page: int,
    size: int,
    sort: str,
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
) -> tuple[list[EmployeeRead], int]:
    manager_alias = aliased(User)
    stmt = select(User).join(Role, User.role_id == Role.id).outerjoin(Division, Division.id == User.division_id).outerjoin(Designation, Designation.id == User.designation_id).outerjoin(manager_alias, manager_alias.id == User.manager_id).outerjoin(Territory, Territory.id == User.territory_id).outerjoin(Zone, Zone.id == Territory.zone_id).where(User.company_id == actor.company_id, User.is_deleted.is_(False))
    count_stmt = select(func.count()).select_from(User).outerjoin(Role, User.role_id == Role.id).outerjoin(Division, Division.id == User.division_id).outerjoin(Designation, Designation.id == User.designation_id).outerjoin(manager_alias, manager_alias.id == User.manager_id).outerjoin(Territory, Territory.id == User.territory_id).outerjoin(Zone, Zone.id == Territory.zone_id).where(User.company_id == actor.company_id, User.is_deleted.is_(False))

    visible = await scoped_user_ids(db, actor)
    if visible is not None:
        stmt = stmt.where(User.id.in_(visible))
        count_stmt = count_stmt.where(User.id.in_(visible))

    filters = []
    if search:
        needle = f"%{search}%"
        filters.append(or_(User.name.ilike(needle), User.email.ilike(needle), User.phone.ilike(needle), User.employee_code.ilike(needle), Role.name.ilike(needle), Role.code.ilike(needle), Territory.name.ilike(needle), Division.name.ilike(needle), Designation.name.ilike(needle), manager_alias.name.ilike(needle), Territory.area.ilike(needle), Territory.zone.ilike(needle), Territory.region.ilike(needle)))
    if role_id:
        filters.append(User.role_id == role_id)
    if designation_id:
        filters.append(User.designation_id == designation_id)
    if division_id:
        filters.append(User.division_id == division_id)
    if manager_id:
        filters.append(User.manager_id == manager_id)
    if territory_id:
        filters.append(User.territory_id == territory_id)
    if zone_id:
        filters.append(Territory.zone_id == zone_id)
    if region_id:
        filters.append(Territory.region_id == region_id)
    if work_type:
        filters.append(User.work_type == work_type)
    if employment_status:
        filters.append(User.employment_status == employment_status)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))
    for condition in filters:
        stmt = stmt.where(condition)
        count_stmt = count_stmt.where(condition)

    sort_map = {
        "name": User.name,
        "email": User.email,
        "employee_code": User.employee_code,
        "created_at": User.created_at,
        "updated_at": User.updated_at,
    }
    direction_desc = sort.startswith("-")
    sort_key = sort.lstrip("-")
    sort_col = sort_map.get(sort_key, User.name)
    stmt = stmt.order_by(sort_col.desc() if direction_desc else sort_col.asc())
    total = int((await db.scalar(count_stmt)) or 0)
    users = list((await db.scalars(stmt.offset((page - 1) * size).limit(size))).all())
    items = [await _employee_read(db, item) for item in users]
    return items, total


async def get_employee(db: AsyncSession, *, actor: User, user_id: uuid.UUID) -> EmployeeRead:
    item = await db.get(User, user_id)
    if not item or item.company_id != actor.company_id or item.is_deleted:
        raise HTTPException(404, "Employee not found")
    await ensure_user_in_scope(db, actor, item)
    return await _employee_read(db, item)


async def create_employee(db: AsyncSession, *, actor: User, data: EmployeeCreate, request: Request | None = None) -> EmployeeRead:
    await _validate_employee_links(db, company_id=actor.company_id, data=data)
    await _ensure_unique_employee_code(db, company_id=actor.company_id, employee_code=data.employee_code)
    await _ensure_unique_email(db, email=data.email)
    payload = data.model_dump(exclude={"password", "manager_id", "territory_id"}, mode="json")
    item = User(company_id=actor.company_id, hashed_password=hash_password(data.password), **payload)
    db.add(item)
    await db.flush()
    if data.manager_id is not None:
        await set_primary_manager_assignment(db, actor=actor, target_user=item, manager_id=data.manager_id, effective_from=None, request=request)
    if data.territory_id is not None:
        await set_primary_territory_assignment(db, actor=actor, target_user=item, territory_id=data.territory_id, effective_from=None, request=request)
    await audit(db, actor.company_id, actor.id, "employee", item.id, "employee.created", after=_employee_base_snapshot(item), request=request, entity_label=item.name, module="workforce")
    await db.commit()
    await db.refresh(item)
    role = await db.get(Role, item.role_id)
    await _safe_notify(
        db,
        actor=actor,
        payload=NotificationCreate(
            recipient_user_id=item.id,
            type="user_created",
            title="Employee account created",
            message=f"Your employee account has been created with role {role.name if role else 'assigned role'}.",
            severity="success",
            entity_type="employee",
            entity_id=item.id,
            action_url=f"/admin/users?tab=users&user_id={item.id}",
        ),
    )
    return await _employee_read(db, item)


async def update_employee(db: AsyncSession, *, actor: User, user_id: uuid.UUID, data: EmployeeUpdate, request: Request | None = None) -> EmployeeRead:
    item = await db.get(User, user_id)
    if not item or item.company_id != actor.company_id or item.is_deleted:
        raise HTTPException(404, "Employee not found")
    await ensure_user_in_scope(db, actor, item)
    await _validate_employee_links(db, company_id=actor.company_id, data=data)
    await _ensure_unique_employee_code(db, company_id=actor.company_id, employee_code=data.employee_code, exclude_user_id=item.id)
    if "email" in data.model_fields_set:
        await _ensure_unique_email(db, email=data.email, exclude_user_id=item.id)
    before = _employee_base_snapshot(item)
    before_manager_id = item.manager_id
    before_territory_id = item.territory_id
    values = data.model_dump(exclude_unset=True, exclude={"password", "manager_id", "territory_id"}, mode="json")
    password = data.password
    if password:
        item.hashed_password = hash_password(password)
    for key, value in values.items():
        setattr(item, key, value)
    if "manager_id" in data.model_fields_set:
        await set_primary_manager_assignment(db, actor=actor, target_user=item, manager_id=data.manager_id, effective_from=None, request=request)
    if "territory_id" in data.model_fields_set:
        await set_primary_territory_assignment(db, actor=actor, target_user=item, territory_id=data.territory_id, effective_from=None, request=request)
    await audit(db, actor.company_id, actor.id, "employee", item.id, "employee.updated", before=before, after=_employee_base_snapshot(item), request=request, entity_label=item.name, module="workforce")
    await db.commit()
    await db.refresh(item)
    if before_manager_id != item.manager_id and item.manager_id:
        manager = await db.get(User, item.manager_id)
        await _safe_notify(
            db,
            actor=actor,
            payload=NotificationCreate(
                recipient_user_id=item.id,
                type="manager_assignment_changed",
                title="Manager assignment updated",
                message=f"Your reporting manager has been changed to {manager.name if manager else 'a new manager'}.",
                severity="info",
                entity_type="employee",
                entity_id=item.id,
                action_url=f"/admin/users?tab=hierarchy&user_id={item.id}",
            ),
        )
    if before_territory_id != item.territory_id and item.territory_id:
        territory = await db.get(Territory, item.territory_id)
        await _safe_notify(
            db,
            actor=actor,
            payload=NotificationCreate(
                recipient_user_id=item.id,
                type="territory_assignment_changed",
                title="Territory assignment updated",
                message=f"Your primary territory has been changed to {territory.name if territory else 'the assigned territory'}.",
                severity="info",
                entity_type="employee",
                entity_id=item.id,
                action_url=f"/admin/users?tab=hierarchy&user_id={item.id}",
            ),
        )
    return await _employee_read(db, item)


async def set_employee_active(db: AsyncSession, *, actor: User, user_id: uuid.UUID, is_active: bool, request: Request | None = None) -> EmployeeRead:
    item = await db.get(User, user_id)
    if not item or item.company_id != actor.company_id or item.is_deleted:
        raise HTTPException(404, "Employee not found")
    await ensure_user_in_scope(db, actor, item)
    if not is_active:
        active_direct_reports = int((await db.scalar(select(func.count()).select_from(User).where(User.company_id == actor.company_id, User.manager_id == item.id, User.is_deleted.is_(False), User.is_active.is_(True)))) or 0)
        if active_direct_reports:
            raise HTTPException(409, "Cannot deactivate an employee with active direct reports")
    before = _employee_base_snapshot(item)
    item.is_active = is_active
    await audit(db, actor.company_id, actor.id, "employee", item.id, "employee.activated" if is_active else "employee.deactivated", before=before, after=_employee_base_snapshot(item), request=request, entity_label=item.name, module="workforce")
    await db.commit()
    await db.refresh(item)
    await _safe_notify(
        db,
        actor=actor,
        payload=NotificationCreate(
            recipient_user_id=item.id,
            type="employee_activated" if is_active else "employee_deactivated",
            title="Employee account activated" if is_active else "Employee account deactivated",
            message="Your employee account is active again." if is_active else "Your employee account has been deactivated. Contact your administrator if this is unexpected.",
            severity="success" if is_active else "warning",
            entity_type="employee",
            entity_id=item.id,
            action_url=f"/admin/users?tab=users&user_id={item.id}",
        ),
    )
    return await _employee_read(db, item)
