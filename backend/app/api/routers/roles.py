import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.models.user import Permission, Role, RoleCode, User
from app.schemas.common import Page
from app.schemas.master import RoleCreate, RoleRead, RoleUpdate
from app.services.audit_service import audit

router = APIRouter(prefix="/roles", tags=["roles"])


class RoleDuplicateRequest(BaseModel):
    name: str | None = None


def _is_super_admin(user: User) -> bool:
    return bool(user.role and user.role.code == RoleCode.SUPER_ADMIN.value)


async def _serialize_role(db: AsyncSession, role: Role) -> dict:
    users_count = int(
        (await db.scalar(select(func.count()).select_from(User).where(User.company_id == role.company_id, User.role_id == role.id, User.is_deleted.is_(False))))
        or 0
    )
    data = RoleRead.model_validate(role).model_dump(mode="json")
    data["users_count"] = users_count
    data["permission_codes"] = sorted(p.code for p in (role.permissions or []))
    return data


@router.get("", response_model=Page)
async def list_roles(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN, RoleCode.MANAGER)
    stmt = select(Role).where(Role.company_id == user.company_id, Role.is_deleted.is_(False))
    if not _is_super_admin(user):
        stmt = stmt.where(Role.code != RoleCode.SUPER_ADMIN.value)
    if params.is_active is not None:
        stmt = stmt.where(Role.is_active.is_(params.is_active))
    if params.search:
        stmt = stmt.where(Role.name.ilike(f"%{params.search.strip()}%"))
    total = int((await db.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)
    rows = list((await db.scalars(stmt.order_by(Role.name.asc()).offset((params.page - 1) * params.size).limit(params.size))).all())
    items = [await _serialize_role(db, r) for r in rows]
    return Page(items=items, total=total, page=params.page, size=params.size)


@router.post("", response_model=RoleRead)
async def create_role(data: RoleCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    assert_role(user, RoleCode.ADMIN)
    if data.code == RoleCode.SUPER_ADMIN.value and not _is_super_admin(user):
        raise HTTPException(403, "Only Super Admin can create a super_admin role")
    existing = await db.scalar(select(Role).where(Role.company_id == user.company_id, Role.name.ilike(data.name.strip()), Role.is_deleted.is_(False)))
    if existing:
        raise HTTPException(409, "A role with this name already exists")
    role = Role(
        company_id=user.company_id,
        name=data.name.strip(),
        code=data.code.strip() or RoleCode.FIELD_STAFF.value,
        description=data.description,
        is_active=data.is_active,
    )
    if data.permission_codes:
        perms: list[Permission] = []
        for code in sorted({c.strip() for c in data.permission_codes if c and c.strip()}):
            p = await db.scalar(select(Permission).where(Permission.code == code))
            if not p:
                p = Permission(code=code, description=code.replace(".", " ").replace("_", " ").title())
                db.add(p)
                await db.flush()
            perms.append(p)
        role.permissions = perms
    db.add(role)
    await db.flush()
    await audit(db, user.company_id, user.id, "roles", role.id, "role.created", request=request, after={"name": role.name, "code": role.code})
    await db.commit()
    await db.refresh(role)
    return await _serialize_role(db, role)


@router.patch("/{role_id}", response_model=RoleRead)
async def update_role(role_id: uuid.UUID, data: RoleUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    assert_role(user, RoleCode.ADMIN)
    role = await db.scalar(select(Role).where(Role.id == role_id, Role.company_id == user.company_id, Role.is_deleted.is_(False)))
    if not role:
        raise HTTPException(404, "Role not found")
    if role.code == RoleCode.SUPER_ADMIN.value and not _is_super_admin(user):
        raise HTTPException(403, "Tenant Admin cannot modify Super Admin role")
    values = data.model_dump(exclude_unset=True)
    if values.get("code") == RoleCode.SUPER_ADMIN.value and not _is_super_admin(user):
        raise HTTPException(403, "Cannot elevate role to super_admin")
    for k, v in values.items():
        setattr(role, k, v.strip() if isinstance(v, str) else v)
    await audit(db, user.company_id, user.id, "roles", role.id, "role.updated", request=request, after=values)
    await db.commit()
    await db.refresh(role)
    return await _serialize_role(db, role)


@router.post("/{role_id}/duplicate", response_model=RoleRead)
async def duplicate_role(
    role_id: uuid.UUID,
    data: RoleDuplicateRequest | None = None,
    request: Request = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    assert_role(user, RoleCode.ADMIN)
    source = await db.scalar(select(Role).where(Role.id == role_id, Role.company_id == user.company_id, Role.is_deleted.is_(False)))
    if not source:
        raise HTTPException(404, "Role not found")
    if source.code == RoleCode.SUPER_ADMIN.value and not _is_super_admin(user):
        raise HTTPException(403, "Tenant Admin cannot duplicate Super Admin role")
    base_name = (data.name.strip() if data and data.name else f"{source.name} Copy")
    clone = Role(
        company_id=user.company_id,
        name=base_name,
        code=source.code,
        description=source.description,
        is_active=True,
    )
    clone.permissions = list(source.permissions or [])
    db.add(clone)
    await db.flush()
    await audit(db, user.company_id, user.id, "roles", clone.id, "role.duplicated", request=request, after={"source_id": str(source.id), "name": clone.name})
    await db.commit()
    await db.refresh(clone)
    return await _serialize_role(db, clone)


@router.delete("/{role_id}")
async def delete_role(role_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    role = await db.scalar(select(Role).where(Role.id == role_id, Role.company_id == user.company_id, Role.is_deleted.is_(False)))
    if not role:
        raise HTTPException(404, "Role not found")
    if role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}:
        raise HTTPException(403, "System administrator roles cannot be deleted")
    assigned = int(
        (await db.scalar(select(func.count()).select_from(User).where(User.company_id == user.company_id, User.role_id == role.id, User.is_deleted.is_(False))))
        or 0
    )
    if assigned > 0:
        raise HTTPException(409, f"Cannot delete role while {assigned} employee(s) are assigned to it. Reassign them first.")
    role.is_deleted = True
    role.is_active = False
    await audit(db, user.company_id, user.id, "roles", role.id, "role.deleted", request=request)
    await db.commit()
    return {"ok": True}
