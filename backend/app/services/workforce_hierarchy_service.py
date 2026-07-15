from __future__ import annotations

import uuid
from collections import defaultdict, deque

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.schemas.workforce import HierarchyEmployeeDetail, HierarchyNode, HierarchyTreeResponse, ReportingChainItem, WorkforceSummaryRead
from app.services.employee_assignment_service import get_manager_history, get_territory_history
from app.services.organization_service import build_hierarchy_tree, employee_scope_query, ensure_user_visible, filter_hierarchy_records, include_matching_ancestors, reporting_chain
from app.services.workforce_service import _employee_read


async def list_workforce_hierarchy(
    db: AsyncSession,
    *,
    actor: User,
    division_id: uuid.UUID | None = None,
    designation_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    zone_id: uuid.UUID | None = None,
    region_id: uuid.UUID | None = None,
    role_id: uuid.UUID | None = None,
    employment_status: str | None = None,
    is_active: bool | None = None,
    search: str | None = None,
) -> HierarchyTreeResponse:
    records, visible_ids = await employee_scope_query(db, actor=actor)
    filtered = filter_hierarchy_records(
        records,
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
    has_filters = any(
        value is not None and value != ""
        for value in [division_id, designation_id, territory_id, zone_id, region_id, role_id, employment_status, search]
    ) or is_active is not None
    included = include_matching_ancestors(records, matched_ids={item.user_id for item in filtered}) if has_filters else filtered
    root_id = actor.id if visible_ids is not None else None
    tree, warnings = build_hierarchy_tree(included, requested_root_id=root_id)
    return HierarchyTreeResponse(items=[HierarchyNode.model_validate(item) for item in tree], warnings=warnings)


async def get_workforce_hierarchy_detail(db: AsyncSession, *, actor: User, user_id: uuid.UUID) -> HierarchyEmployeeDetail:
    records, _ = await employee_scope_query(db, actor=actor)
    lookup = {item.user_id: item for item in records}
    target = await db.get(User, user_id)
    if not target or target.company_id != actor.company_id or target.is_deleted:
        raise HTTPException(404, "Employee not found")
    await ensure_user_visible(db, actor, target)

    employee = await _employee_read(db, target)
    manager_chain = [ReportingChainItem.model_validate(item) for item in reporting_chain(lookup, user_id)]

    direct_report_ids = [record.user_id for record in records if record.manager_id == user_id]
    children_map: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for record in records:
        if record.manager_id:
            children_map[record.manager_id].append(record.user_id)

    descendant_ids: list[uuid.UUID] = []
    seen: set[uuid.UUID] = {user_id}
    queue: deque[uuid.UUID] = deque([user_id])
    while queue:
        current = queue.popleft()
        for child_id in children_map.get(current, []):
            if child_id in seen:
                continue
            seen.add(child_id)
            descendant_ids.append(child_id)
            queue.append(child_id)

    direct_reports = []
    for child_id in direct_report_ids:
        child = await db.get(User, child_id)
        if child:
            direct_reports.append(await _employee_read(db, child))

    descendants = []
    for descendant_id in descendant_ids:
        child = await db.get(User, descendant_id)
        if child:
            descendants.append(await _employee_read(db, child))

    manager_history = await get_manager_history(db, actor=actor, target_user=target)
    territory_history = await get_territory_history(db, actor=actor, target_user=target)
    return HierarchyEmployeeDetail(
        employee=employee,
        manager_chain=manager_chain,
        direct_reports=direct_reports,
        descendants=descendants,
        active_manager_assignment=next((row for row in manager_history if row.is_active and row.is_primary), None),
        active_territory_assignment=next((row for row in territory_history if row.is_active and row.is_primary), None),
        manager_assignment_history=manager_history,
        territory_assignment_history=territory_history,
        warnings=[],
    )


async def get_workforce_summary(db: AsyncSession, *, actor: User) -> WorkforceSummaryRead:
    records, _ = await employee_scope_query(db, actor=actor)
    return WorkforceSummaryRead(
        total_employees=len(records),
        active_accounts=sum(1 for item in records if item.account_active),
        inactive_accounts=sum(1 for item in records if not item.account_active),
        active_employment=sum(1 for item in records if (item.employment_status or "") == "active"),
        inactive_employment=sum(1 for item in records if (item.employment_status or "") != "active"),
        employees_without_manager=sum(1 for item in records if not item.manager_id),
        employees_without_territory=sum(1 for item in records if not item.territory_id),
        employees_without_designation=sum(1 for item in records if not item.designation_id),
        managers_count=sum(1 for item in records if (item.role_code or "") == "manager"),
        field_staff_count=sum(1 for item in records if (item.role_code or "") == "field_staff"),
        divisions_count=len({item.division_id for item in records if item.division_id}),
        territories_count=len({item.territory_id for item in records if item.territory_id}),
    )
