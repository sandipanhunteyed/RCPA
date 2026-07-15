import uuid
from collections import defaultdict, deque
from datetime import datetime

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import utcnow
from app.models.master import Territory
from app.models.user import RoleCode, User
from app.models.workforce import EmployeeManagerAssignment, EmployeeTerritoryAssignment
from app.schemas.workforce import EmployeeAssignmentsRead, ManagerAssignmentRead, TerritoryAssignmentRead
from app.services.audit_service import audit


async def _company_users(db: AsyncSession, company_id: uuid.UUID) -> list[tuple[uuid.UUID, uuid.UUID | None]]:
    rows = await db.execute(
        select(User.id, User.manager_id).where(
            User.company_id == company_id,
            User.is_deleted.is_(False),
        )
    )
    return list(rows.all())


async def scoped_user_ids(db: AsyncSession, actor: User) -> set[uuid.UUID] | None:
    if actor.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}:
        return None
    users = await _company_users(db, actor.company_id)
    children: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for user_id, manager_id in users:
        if manager_id:
            children[manager_id].append(user_id)
    visible: set[uuid.UUID] = {actor.id}
    queue: deque[uuid.UUID] = deque([actor.id])
    while queue:
        current = queue.popleft()
        for child_id in children.get(current, []):
            if child_id not in visible:
                visible.add(child_id)
                queue.append(child_id)
    return visible


async def ensure_user_in_scope(db: AsyncSession, actor: User, target_user: User) -> None:
    if target_user.company_id != actor.company_id:
        raise HTTPException(404, "User not found")
    visible = await scoped_user_ids(db, actor)
    if visible is not None and target_user.id not in visible:
        raise HTTPException(403, "Insufficient permissions")


async def _ensure_manager_valid(db: AsyncSession, actor: User, target_user: User, manager_id: uuid.UUID | None) -> User | None:
    if manager_id is None:
        return None
    if manager_id == target_user.id:
        raise HTTPException(422, "A user cannot be their own manager")
    manager = await db.get(User, manager_id)
    if not manager or manager.company_id != actor.company_id or manager.is_deleted:
        raise HTTPException(404, "Manager not found")
    if not manager.is_active:
        raise HTTPException(422, "Cannot assign an inactive manager")
    await _ensure_no_circular_manager(db, target_user_id=target_user.id, manager=manager)
    return manager


async def _ensure_no_circular_manager(db: AsyncSession, *, target_user_id: uuid.UUID, manager: User) -> None:
    users = await _company_users(db, manager.company_id)
    lookup = {user_id: manager_id for user_id, manager_id in users}
    seen: set[uuid.UUID] = set()
    current = manager.id
    while current:
        if current == target_user_id:
            raise HTTPException(422, "Circular manager hierarchy is not allowed")
        if current in seen:
            break
        seen.add(current)
        current = lookup.get(current)


async def _ensure_territory_valid(db: AsyncSession, actor: User, territory_id: uuid.UUID | None) -> Territory | None:
    if territory_id is None:
        return None
    territory = await db.get(Territory, territory_id)
    if not territory or territory.company_id != actor.company_id or territory.is_deleted:
        raise HTTPException(404, "Territory not found")
    if not territory.is_active:
        raise HTTPException(422, "Cannot assign an inactive territory")
    return territory


async def _close_primary_manager_assignments(db: AsyncSession, *, user_id: uuid.UUID, effective_to: datetime) -> list[EmployeeManagerAssignment]:
    rows = list(
        (
            await db.scalars(
                select(EmployeeManagerAssignment).where(
                    EmployeeManagerAssignment.user_id == user_id,
                    EmployeeManagerAssignment.is_primary.is_(True),
                    EmployeeManagerAssignment.is_active.is_(True),
                )
            )
        ).all()
    )
    for row in rows:
        row.effective_to = effective_to
        row.is_active = False
        row.is_primary = False
    return rows


async def _close_primary_territory_assignments(db: AsyncSession, *, user_id: uuid.UUID, effective_to: datetime) -> list[EmployeeTerritoryAssignment]:
    rows = list(
        (
            await db.scalars(
                select(EmployeeTerritoryAssignment).where(
                    EmployeeTerritoryAssignment.user_id == user_id,
                    EmployeeTerritoryAssignment.is_primary.is_(True),
                    EmployeeTerritoryAssignment.is_active.is_(True),
                )
            )
        ).all()
    )
    for row in rows:
        row.effective_to = effective_to
        row.is_active = False
        row.is_primary = False
    return rows


async def set_primary_manager_assignment(
    db: AsyncSession,
    *,
    actor: User,
    target_user: User,
    manager_id: uuid.UUID | None,
    effective_from: datetime | None,
    request: Request | None = None,
    audit_prefix: str = "employee",
) -> EmployeeManagerAssignment | None:
    await ensure_user_in_scope(db, actor, target_user)
    manager = await _ensure_manager_valid(db, actor, target_user, manager_id)
    starts_at = effective_from or utcnow()
    current = await db.scalar(
        select(EmployeeManagerAssignment).where(
            EmployeeManagerAssignment.user_id == target_user.id,
            EmployeeManagerAssignment.is_primary.is_(True),
            EmployeeManagerAssignment.is_active.is_(True),
        )
    )
    if current and current.manager_id == manager_id:
        target_user.manager_id = manager_id
        return current

    before_manager_id = target_user.manager_id
    before_rows = await _close_primary_manager_assignments(db, user_id=target_user.id, effective_to=starts_at)

    if manager is None:
        target_user.manager_id = None
        if before_manager_id is not None:
            await audit(
                db,
                actor.company_id,
                actor.id,
                "employee",
                target_user.id,
                f"{audit_prefix}.manager_assignment_changed",
                before={"manager_id": str(before_manager_id)},
                after={"manager_id": None},
                request=request,
                entity_label=target_user.name,
                module="workforce",
            )
        return None

    row = EmployeeManagerAssignment(
        company_id=actor.company_id,
        user_id=target_user.id,
        manager_id=manager.id,
        effective_from=starts_at,
        effective_to=None,
        is_primary=True,
        is_active=True,
        assigned_by=actor.id,
    )
    db.add(row)
    target_user.manager_id = manager.id
    action = f"{audit_prefix}.manager_assignment_changed" if before_rows or before_manager_id else f"{audit_prefix}.manager_assigned"
    await audit(
        db,
        actor.company_id,
        actor.id,
        "employee",
        target_user.id,
        action,
        before={"manager_id": str(before_manager_id) if before_manager_id else None},
        after={"manager_id": str(manager.id), "manager_name": manager.name},
        request=request,
        entity_label=target_user.name,
        module="workforce",
    )
    await db.flush()
    return row


async def set_primary_territory_assignment(
    db: AsyncSession,
    *,
    actor: User,
    target_user: User,
    territory_id: uuid.UUID | None,
    effective_from: datetime | None,
    request: Request | None = None,
    audit_prefix: str = "employee",
) -> EmployeeTerritoryAssignment | None:
    await ensure_user_in_scope(db, actor, target_user)
    territory = await _ensure_territory_valid(db, actor, territory_id)
    starts_at = effective_from or utcnow()
    current = await db.scalar(
        select(EmployeeTerritoryAssignment).where(
            EmployeeTerritoryAssignment.user_id == target_user.id,
            EmployeeTerritoryAssignment.is_primary.is_(True),
            EmployeeTerritoryAssignment.is_active.is_(True),
        )
    )
    if current and current.territory_id == territory_id:
        target_user.territory_id = territory_id
        return current

    before_territory_id = target_user.territory_id
    before_rows = await _close_primary_territory_assignments(db, user_id=target_user.id, effective_to=starts_at)

    if territory is None:
        target_user.territory_id = None
        if before_territory_id is not None:
            await audit(
                db,
                actor.company_id,
                actor.id,
                "employee",
                target_user.id,
                f"{audit_prefix}.territory_assignment_changed",
                before={"territory_id": str(before_territory_id)},
                after={"territory_id": None},
                request=request,
                entity_label=target_user.name,
                module="workforce",
            )
        return None

    row = EmployeeTerritoryAssignment(
        company_id=actor.company_id,
        user_id=target_user.id,
        territory_id=territory.id,
        effective_from=starts_at,
        effective_to=None,
        is_primary=True,
        is_active=True,
        assigned_by=actor.id,
    )
    db.add(row)
    target_user.territory_id = territory.id
    action = f"{audit_prefix}.territory_assignment_changed" if before_rows or before_territory_id else f"{audit_prefix}.territory_assigned"
    await audit(
        db,
        actor.company_id,
        actor.id,
        "employee",
        target_user.id,
        action,
        before={"territory_id": str(before_territory_id) if before_territory_id else None},
        after={"territory_id": str(territory.id), "territory_name": territory.name},
        request=request,
        entity_label=target_user.name,
        module="workforce",
    )
    await db.flush()
    return row


async def list_assignments(db: AsyncSession, *, actor: User, target_user: User) -> EmployeeAssignmentsRead:
    await ensure_user_in_scope(db, actor, target_user)
    manager_rows = list(
        (
            await db.scalars(
                select(EmployeeManagerAssignment)
                .where(
                    EmployeeManagerAssignment.company_id == actor.company_id,
                    EmployeeManagerAssignment.user_id == target_user.id,
                )
                .order_by(EmployeeManagerAssignment.effective_from.desc())
            )
        ).all()
    )
    territory_rows = list(
        (
            await db.scalars(
                select(EmployeeTerritoryAssignment)
                .where(
                    EmployeeTerritoryAssignment.company_id == actor.company_id,
                    EmployeeTerritoryAssignment.user_id == target_user.id,
                )
                .order_by(EmployeeTerritoryAssignment.effective_from.desc())
            )
        ).all()
    )

    manager_ids = {row.manager_id for row in manager_rows if row.manager_id}
    territory_ids = {row.territory_id for row in territory_rows if row.territory_id}
    managers = {item.id: item for item in (await db.scalars(select(User).where(User.id.in_(manager_ids)))).all()} if manager_ids else {}
    territories = {item.id: item for item in (await db.scalars(select(Territory).where(Territory.id.in_(territory_ids)))).all()} if territory_ids else {}

    return EmployeeAssignmentsRead(
        manager_assignments=[
            ManagerAssignmentRead(
                id=row.id,
                company_id=row.company_id,
                user_id=row.user_id,
                manager_id=row.manager_id,
                manager_name=managers[row.manager_id].name if row.manager_id in managers else None,
                effective_from=row.effective_from,
                effective_to=row.effective_to,
                is_primary=row.is_primary,
                is_active=row.is_active,
                assigned_by=row.assigned_by,
                created_at=row.created_at,
                updated_at=row.updated_at,
            )
            for row in manager_rows
        ],
        territory_assignments=[
            TerritoryAssignmentRead(
                id=row.id,
                company_id=row.company_id,
                user_id=row.user_id,
                territory_id=row.territory_id,
                territory_name=territories[row.territory_id].name if row.territory_id in territories else None,
                zone_name=territories[row.territory_id].zone if row.territory_id in territories else None,
                region_name=territories[row.territory_id].region if row.territory_id in territories else None,
                effective_from=row.effective_from,
                effective_to=row.effective_to,
                is_primary=row.is_primary,
                is_active=row.is_active,
                assigned_by=row.assigned_by,
                created_at=row.created_at,
                updated_at=row.updated_at,
            )
            for row in territory_rows
        ],
    )


async def update_manager_assignment(
    db: AsyncSession,
    *,
    actor: User,
    assignment: EmployeeManagerAssignment,
    manager_id: uuid.UUID | None,
    effective_from: datetime | None,
    effective_to: datetime | None,
    is_active: bool | None,
    request: Request | None = None,
) -> EmployeeManagerAssignment | None:
    target_user = await db.get(User, assignment.user_id)
    if not target_user:
        raise HTTPException(404, "User not found")
    await ensure_user_in_scope(db, actor, target_user)
    if manager_id is not None and manager_id != assignment.manager_id:
        return await set_primary_manager_assignment(
            db,
            actor=actor,
            target_user=target_user,
            manager_id=manager_id,
            effective_from=effective_from,
            request=request,
        )

    before = {
        "manager_id": str(assignment.manager_id) if assignment.manager_id else None,
        "effective_from": assignment.effective_from.isoformat(),
        "effective_to": assignment.effective_to.isoformat() if assignment.effective_to else None,
        "is_active": assignment.is_active,
    }
    if effective_from is not None:
        assignment.effective_from = effective_from
    if effective_to is not None:
        assignment.effective_to = effective_to
    if is_active is not None:
        assignment.is_active = is_active
    if (is_active is False or effective_to is not None) and assignment.is_primary and target_user.manager_id == assignment.manager_id:
        target_user.manager_id = None
        assignment.is_primary = False
    await audit(
        db,
        actor.company_id,
        actor.id,
        "employee",
        target_user.id,
        "employee.manager_assignment_changed",
        before=before,
        after={
            "manager_id": str(assignment.manager_id) if assignment.manager_id else None,
            "effective_from": assignment.effective_from.isoformat(),
            "effective_to": assignment.effective_to.isoformat() if assignment.effective_to else None,
            "is_active": assignment.is_active,
        },
        request=request,
        entity_label=target_user.name,
        module="workforce",
    )
    return assignment


async def update_territory_assignment(
    db: AsyncSession,
    *,
    actor: User,
    assignment: EmployeeTerritoryAssignment,
    territory_id: uuid.UUID | None,
    effective_from: datetime | None,
    effective_to: datetime | None,
    is_active: bool | None,
    request: Request | None = None,
) -> EmployeeTerritoryAssignment | None:
    target_user = await db.get(User, assignment.user_id)
    if not target_user:
        raise HTTPException(404, "User not found")
    await ensure_user_in_scope(db, actor, target_user)
    if territory_id is not None and territory_id != assignment.territory_id:
        return await set_primary_territory_assignment(
            db,
            actor=actor,
            target_user=target_user,
            territory_id=territory_id,
            effective_from=effective_from,
            request=request,
        )

    before = {
        "territory_id": str(assignment.territory_id) if assignment.territory_id else None,
        "effective_from": assignment.effective_from.isoformat(),
        "effective_to": assignment.effective_to.isoformat() if assignment.effective_to else None,
        "is_active": assignment.is_active,
    }
    if effective_from is not None:
        assignment.effective_from = effective_from
    if effective_to is not None:
        assignment.effective_to = effective_to
    if is_active is not None:
        assignment.is_active = is_active
    if (is_active is False or effective_to is not None) and assignment.is_primary and target_user.territory_id == assignment.territory_id:
        target_user.territory_id = None
        assignment.is_primary = False
    await audit(
        db,
        actor.company_id,
        actor.id,
        "employee",
        target_user.id,
        "employee.territory_assignment_changed",
        before=before,
        after={
            "territory_id": str(assignment.territory_id) if assignment.territory_id else None,
            "effective_from": assignment.effective_from.isoformat(),
            "effective_to": assignment.effective_to.isoformat() if assignment.effective_to else None,
            "is_active": assignment.is_active,
        },
        request=request,
        entity_label=target_user.name,
        module="workforce",
    )
    return assignment
