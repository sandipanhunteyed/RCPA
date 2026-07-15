from __future__ import annotations

import logging
import uuid
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException
from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Territory
from app.models.user import Role, RoleCode, User
from app.models.workforce import Designation, Division, Region, Zone
from app.services.master_upsert_service import normalize_name

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class EmployeeHierarchyRecord:
    user_id: uuid.UUID
    company_id: uuid.UUID
    employee_code: str | None
    full_name: str
    email: str
    phone: str | None
    role_id: uuid.UUID | None
    role_name: str | None
    role_code: str | None
    designation_id: uuid.UUID | None
    designation_name: str | None
    division_id: uuid.UUID | None
    division_name: str | None
    manager_id: uuid.UUID | None
    manager_name: str | None
    territory_id: uuid.UUID | None
    territory_name: str | None
    territory_area: str | None
    zone_id: uuid.UUID | None
    zone_name: str | None
    region_id: uuid.UUID | None
    region_name: str | None
    employment_status: str | None
    account_active: bool


def _role_code(actor: User) -> str:
    return actor.role.code if actor.role else ""


def _is_company_admin(actor: User) -> bool:
    return _role_code(actor) in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}


async def company_manager_pairs(db: AsyncSession, company_id: uuid.UUID) -> list[tuple[uuid.UUID, uuid.UUID | None]]:
    rows = await db.execute(
        select(User.id, User.manager_id).where(
            User.company_id == company_id,
            User.is_deleted.is_(False),
        )
    )
    return list(rows.all())


async def visible_user_ids(db: AsyncSession, actor: User) -> set[uuid.UUID] | None:
    if _is_company_admin(actor):
        return None

    pairs = await company_manager_pairs(db, actor.company_id)
    children: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for user_id, manager_id in pairs:
        if manager_id:
            children[manager_id].append(user_id)

    if _role_code(actor) == RoleCode.MANAGER.value:
        visible: set[uuid.UUID] = {actor.id}
        queue: deque[uuid.UUID] = deque([actor.id])
        while queue:
            current = queue.popleft()
            for child_id in children.get(current, []):
                if child_id not in visible:
                    visible.add(child_id)
                    queue.append(child_id)
        return visible

    return {actor.id}


async def ensure_user_visible(db: AsyncSession, actor: User, target_user: User) -> None:
    if target_user.company_id != actor.company_id or target_user.is_deleted:
        raise HTTPException(404, "Employee not found")
    visible = await visible_user_ids(db, actor)
    if visible is not None and target_user.id not in visible:
        raise HTTPException(403, "Insufficient permissions")


async def scoped_user_ids(db: AsyncSession, actor: User) -> set[uuid.UUID] | None:
    return await visible_user_ids(db, actor)


async def ensure_user_in_scope(db: AsyncSession, actor: User, target_user: User) -> None:
    await ensure_user_visible(db, actor, target_user)


async def validate_manager_assignment(
    db: AsyncSession,
    *,
    actor: User,
    target_user: User,
    manager_id: uuid.UUID | None,
) -> User | None:
    if manager_id is None:
        return None
    if manager_id == target_user.id:
        raise HTTPException(422, "A user cannot be their own manager")
    manager = await db.get(User, manager_id)
    if not manager or manager.company_id != actor.company_id or manager.is_deleted:
        raise HTTPException(404, "Manager not found")
    if not manager.is_active:
        raise HTTPException(422, "Cannot assign an inactive manager")
    await ensure_user_visible(db, actor, target_user)
    await detect_circular_manager_assignment(db, company_id=actor.company_id, target_user_id=target_user.id, proposed_manager_id=manager.id)
    return manager


async def detect_circular_manager_assignment(
    db: AsyncSession,
    *,
    company_id: uuid.UUID,
    target_user_id: uuid.UUID,
    proposed_manager_id: uuid.UUID,
) -> None:
    pairs = await company_manager_pairs(db, company_id)
    lookup = {user_id: manager_id for user_id, manager_id in pairs}
    seen: set[uuid.UUID] = set()
    current: uuid.UUID | None = proposed_manager_id
    while current:
        if current == target_user_id:
            raise HTTPException(422, "Circular manager hierarchy is not allowed")
        if current in seen:
            break
        seen.add(current)
        current = lookup.get(current)


async def hierarchy_records(
    db: AsyncSession,
    *,
    company_id: uuid.UUID,
    visible_ids: set[uuid.UUID] | None = None,
) -> list[EmployeeHierarchyRecord]:
    manager_alias = User.__table__.alias("manager_user")
    stmt = (
        select(
            User.id,
            User.company_id,
            User.employee_code,
            User.name,
            User.email,
            User.phone,
            User.role_id,
            Role.name,
            Role.code,
            User.designation_id,
            Designation.name,
            User.division_id,
            Division.name,
            User.manager_id,
            manager_alias.c.name,
            User.territory_id,
            Territory.name,
            Territory.area,
            Territory.zone,
            Territory.region,
            Territory.zone_id,
            Zone.name,
            Territory.region_id,
            Region.name,
            User.employment_status,
            User.is_active,
        )
        .join(Role, User.role_id == Role.id)
        .outerjoin(Division, Division.id == User.division_id)
        .outerjoin(Designation, Designation.id == User.designation_id)
        .outerjoin(manager_alias, manager_alias.c.id == User.manager_id)
        .outerjoin(Territory, Territory.id == User.territory_id)
        .outerjoin(Zone, Zone.id == Territory.zone_id)
        .outerjoin(Region, Region.id == Territory.region_id)
        .where(User.company_id == company_id, User.is_deleted.is_(False))
    )
    if visible_ids is not None:
        if not visible_ids:
            return []
        stmt = stmt.where(User.id.in_(visible_ids))
    rows = (await db.execute(stmt)).all()
    return [
        EmployeeHierarchyRecord(
            user_id=row[0],
            company_id=row[1],
            employee_code=row[2],
            full_name=row[3],
            email=row[4],
            phone=row[5],
            role_id=row[6],
            role_name=row[7],
            role_code=row[8],
            designation_id=row[9],
            designation_name=row[10],
            division_id=row[11],
            division_name=row[12],
            manager_id=row[13],
            manager_name=row[14],
            territory_id=row[15],
            territory_name=row[16],
            territory_area=row[17],
            zone_id=row[20],
            zone_name=row[21] or row[18],
            region_id=row[22],
            region_name=row[23] or row[19],
            employment_status=row[24],
            account_active=row[25],
        )
        for row in rows
    ]


def filter_hierarchy_records(
    records: list[EmployeeHierarchyRecord],
    *,
    division_id: uuid.UUID | None = None,
    designation_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    zone_id: uuid.UUID | None = None,
    region_id: uuid.UUID | None = None,
    role_id: uuid.UUID | None = None,
    employment_status: str | None = None,
    is_active: bool | None = None,
    search: str | None = None,
) -> list[EmployeeHierarchyRecord]:
    results = records
    if division_id:
        results = [item for item in results if item.division_id == division_id]
    if designation_id:
        results = [item for item in results if item.designation_id == designation_id]
    if territory_id:
        results = [item for item in results if item.territory_id == territory_id]
    if zone_id:
        results = [item for item in results if item.zone_id == zone_id]
    if region_id:
        results = [item for item in results if item.region_id == region_id]
    if role_id:
        results = [item for item in results if item.role_id == role_id]
    if employment_status:
        results = [item for item in results if (item.employment_status or "") == employment_status]
    if is_active is not None:
        results = [item for item in results if item.account_active is is_active]
    if search:
        needle = normalize_name(search)
        results = [
            item
            for item in results
            if needle in normalize_name(item.full_name)
            or needle in normalize_name(item.email)
            or needle in normalize_name(item.phone or "")
            or needle in normalize_name(item.employee_code or "")
            or needle in normalize_name(item.role_name or "")
            or needle in normalize_name(item.designation_name or "")
            or needle in normalize_name(item.division_name or "")
            or needle in normalize_name(item.manager_name or "")
            or needle in normalize_name(item.territory_name or "")
            or needle in normalize_name(item.territory_area or "")
            or needle in normalize_name(item.zone_name or "")
            or needle in normalize_name(item.region_name or "")
        ]
    return results


def _ancestor_ids(record_lookup: dict[uuid.UUID, EmployeeHierarchyRecord], user_id: uuid.UUID) -> set[uuid.UUID]:
    ancestors: set[uuid.UUID] = set()
    current = record_lookup.get(user_id)
    seen: set[uuid.UUID] = set()
    while current and current.manager_id:
        if current.manager_id in seen:
            break
        seen.add(current.manager_id)
        parent = record_lookup.get(current.manager_id)
        if not parent:
            break
        ancestors.add(parent.user_id)
        current = parent
    return ancestors


def build_hierarchy_tree(
    records: list[EmployeeHierarchyRecord],
    *,
    requested_root_id: uuid.UUID | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    record_lookup = {item.user_id: item for item in records}
    children_lookup: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for item in records:
        if item.manager_id and item.manager_id in record_lookup:
            children_lookup[item.manager_id].append(item.user_id)

    descendant_counts: dict[uuid.UUID, int] = {}
    warnings: list[str] = []

    def count_descendants(node_id: uuid.UUID, trail: set[uuid.UUID]) -> int:
        if node_id in descendant_counts:
            return descendant_counts[node_id]
        if node_id in trail:
            warning = f"Circular hierarchy detected while counting descendants for {node_id}"
            warnings.append(warning)
            logger.warning(warning)
            return 0
        total = 0
        next_trail = set(trail)
        next_trail.add(node_id)
        for child_id in children_lookup.get(node_id, []):
            total += 1 + count_descendants(child_id, next_trail)
        descendant_counts[node_id] = total
        return total

    for user_id in record_lookup:
        count_descendants(user_id, set())

    def serialize(node_id: uuid.UUID, trail: set[uuid.UUID]) -> dict[str, Any]:
        record = record_lookup[node_id]
        if node_id in trail:
            warning = f"Circular manager relationship detected for {record.full_name}"
            warnings.append(warning)
            logger.warning(warning)
            return {
                "user_id": record.user_id,
                "employee_code": record.employee_code,
                "full_name": record.full_name,
                "email": record.email,
                "phone": record.phone,
                "role_id": record.role_id,
                "role_name": record.role_name,
                "designation_id": record.designation_id,
                "designation_name": record.designation_name,
                "division_id": record.division_id,
                "division_name": record.division_name,
                "manager_id": record.manager_id,
                "manager_name": record.manager_name,
                "territory_id": record.territory_id,
                "territory_name": record.territory_name,
                "territory_area": record.territory_area,
                "zone_name": record.zone_name,
                "region_name": record.region_name,
                "employment_status": record.employment_status,
                "account_active": record.account_active,
                "direct_report_count": len(children_lookup.get(node_id, [])),
                "total_descendant_count": descendant_counts.get(node_id, 0),
                "warning": warning,
                "children": [],
            }
        next_trail = set(trail)
        next_trail.add(node_id)
        return {
            "user_id": record.user_id,
            "employee_code": record.employee_code,
            "full_name": record.full_name,
            "email": record.email,
            "phone": record.phone,
            "role_id": record.role_id,
            "role_name": record.role_name,
            "designation_id": record.designation_id,
            "designation_name": record.designation_name,
            "division_id": record.division_id,
            "division_name": record.division_name,
            "manager_id": record.manager_id,
            "manager_name": record.manager_name,
            "territory_id": record.territory_id,
            "territory_name": record.territory_name,
            "territory_area": record.territory_area,
            "zone_name": record.zone_name,
            "region_name": record.region_name,
            "employment_status": record.employment_status,
            "account_active": record.account_active,
            "direct_report_count": len(children_lookup.get(node_id, [])),
            "total_descendant_count": descendant_counts.get(node_id, 0),
            "children": [serialize(child_id, next_trail) for child_id in sorted(children_lookup.get(node_id, []), key=lambda child: record_lookup[child].full_name.lower())],
        }

    root_ids: list[uuid.UUID]
    if requested_root_id and requested_root_id in record_lookup:
        root_ids = [requested_root_id]
    else:
        root_ids = sorted(
            [
                item.user_id
                for item in records
                if item.manager_id not in record_lookup
            ],
            key=lambda user_id: record_lookup[user_id].full_name.lower(),
        )
    tree = [serialize(root_id, set()) for root_id in root_ids]
    return tree, list(dict.fromkeys(warnings))


def reporting_chain(record_lookup: dict[uuid.UUID, EmployeeHierarchyRecord], user_id: uuid.UUID) -> list[dict[str, Any]]:
    chain: list[dict[str, Any]] = []
    seen: set[uuid.UUID] = set()
    current = record_lookup.get(user_id)
    while current and current.manager_id:
        if current.manager_id in seen:
            warning = f"Circular reporting chain detected while reading ancestors for {user_id}"
            logger.warning(warning)
            break
        seen.add(current.manager_id)
        manager = record_lookup.get(current.manager_id)
        if not manager:
            break
        chain.append(
            {
                "user_id": manager.user_id,
                "employee_code": manager.employee_code,
                "full_name": manager.full_name,
                "role_name": manager.role_name,
                "designation_name": manager.designation_name,
                "territory_name": manager.territory_name,
            }
        )
        current = manager
    return chain


def include_matching_ancestors(
    records: list[EmployeeHierarchyRecord],
    *,
    matched_ids: set[uuid.UUID],
) -> list[EmployeeHierarchyRecord]:
    if not matched_ids:
        return []
    lookup = {item.user_id: item for item in records}
    included = set(matched_ids)
    for user_id in list(matched_ids):
        included.update(_ancestor_ids(lookup, user_id))
    return [item for item in records if item.user_id in included]


async def workforce_summary_rows(db: AsyncSession, *, actor: User) -> list[EmployeeHierarchyRecord]:
    scope_ids = await visible_user_ids(db, actor)
    return await hierarchy_records(db, company_id=actor.company_id, visible_ids=scope_ids)


async def employee_scope_query(
    db: AsyncSession,
    *,
    actor: User,
) -> tuple[list[EmployeeHierarchyRecord], set[uuid.UUID] | None]:
    scope_ids = await visible_user_ids(db, actor)
    rows = await hierarchy_records(db, company_id=actor.company_id, visible_ids=scope_ids)
    return rows, scope_ids
