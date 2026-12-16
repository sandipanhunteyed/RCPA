from __future__ import annotations

import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.beat import Beat
from app.models.master import Territory
from app.models.user import RoleCode, User
from app.models.workforce import Designation, Region, Zone


async def sync_user_geo_from_territory(db: AsyncSession, target: User) -> None:
    """Ensure Zone -> Region -> Territory -> Beat consistency on a user record."""
    if target.beat_id and not target.territory_id:
        beat = await db.get(Beat, target.beat_id)
        if beat and beat.company_id == target.company_id:
            target.territory_id = beat.territory_id
    if target.territory_id:
        territory = await db.get(Territory, target.territory_id)
        if territory and territory.company_id == target.company_id:
            if territory.region_id and not target.region_id:
                target.region_id = territory.region_id
            if territory.zone_id and not target.zone_id:
                target.zone_id = territory.zone_id
    if target.region_id and not target.zone_id:
        region = await db.get(Region, target.region_id)
        if region and region.company_id == target.company_id and region.zone_id:
            target.zone_id = region.zone_id


async def build_hierarchy_snapshot(db: AsyncSession, user: User) -> dict:
    """Capture immutable hierarchy & geo snapshot at the time of an activity."""
    await sync_user_geo_from_territory(db, user)
    designation = await db.get(Designation, user.designation_id) if user.designation_id else None
    manager = await db.get(User, user.manager_id) if user.manager_id else None
    zone = await db.get(Zone, user.zone_id) if user.zone_id else None
    region = await db.get(Region, user.region_id) if user.region_id else None
    territory = await db.get(Territory, user.territory_id) if user.territory_id else None
    beat = await db.get(Beat, user.beat_id) if user.beat_id else None

    return {
        "user_id": str(user.id),
        "user_name": user.name,
        "employee_code": user.employee_code,
        "designation_id": str(designation.id) if designation else None,
        "designation_name": designation.name if designation else None,
        "hierarchy_level": designation.hierarchy_level if designation else None,
        "manager_id": str(manager.id) if manager else None,
        "manager_name": manager.name if manager else None,
        "zone_id": str(zone.id) if zone else None,
        "zone_name": zone.name if zone else None,
        "region_id": str(region.id) if region else None,
        "region_name": region.name if region else None,
        "territory_id": str(territory.id) if territory else None,
        "territory_name": (territory.area or territory.name) if territory else None,
        "beat_id": str(beat.id) if beat else None,
        "beat_name": beat.name if beat else None,
        "captured_at": datetime.now(timezone.utc).isoformat(),
    }


async def get_visible_user_ids(db: AsyncSession, actor: User) -> set[uuid.UUID] | None:
    """Return None for admin/super_admin (full company scope), or visible user UUIDs for managers/MRs."""
    role_code = actor.role.code if actor.role else None
    if role_code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}:
        return None
    if role_code == RoleCode.FIELD_STAFF.value:
        return {actor.id}

    rows = (
        await db.execute(
            select(User.id, User.manager_id).where(
                User.company_id == actor.company_id,
                User.is_deleted.is_(False),
            )
        )
    ).all()
    children: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for uid, mid in rows:
        if mid:
            children[mid].append(uid)

    visible: set[uuid.UUID] = {actor.id}
    queue: deque[uuid.UUID] = deque([actor.id])
    while queue:
        curr = queue.popleft()
        for child_id in children.get(curr, []):
            if child_id not in visible:
                visible.add(child_id)
                queue.append(child_id)
    return visible
