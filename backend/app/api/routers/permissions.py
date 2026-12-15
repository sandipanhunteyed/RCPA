import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role, current_user, db_session, has_module_access
from app.models.user import Permission, Role, RoleCode, User
from app.schemas.notification import NotificationCreate
from app.services.audit_service import audit
from app.services.notification_service import notification_service

router = APIRouter(tags=["permissions"])
ADMIN_ROLES = (RoleCode.ADMIN,)


class PermissionRead(BaseModel):
    id: uuid.UUID
    code: str
    description: str | None = None


class RolePermissionsUpdate(BaseModel):
    permission_codes: list[str]


@router.get("/permissions", response_model=list[PermissionRead])
async def list_permissions(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> list[PermissionRead]:
    assert_role(user, *ADMIN_ROLES)
    rows = list((await db.scalars(select(Permission).order_by(Permission.code.asc()))).all())
    return [PermissionRead.model_validate(row, from_attributes=True) for row in rows]


@router.get("/roles/{role_id}/permissions", response_model=list[PermissionRead])
async def get_role_permissions(role_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> list[PermissionRead]:
    assert_role(user, *ADMIN_ROLES)
    role = await db.get(Role, role_id)
    if not role or role.company_id != user.company_id or role.is_deleted:
        raise HTTPException(404, "Role not found")
    if role.code == RoleCode.SUPER_ADMIN.value and user.role.code != RoleCode.SUPER_ADMIN.value:
        raise HTTPException(403, "Tenant Admin cannot view Super Admin permissions")
    return [PermissionRead.model_validate(permission, from_attributes=True) for permission in sorted(role.permissions, key=lambda item: item.code)]


@router.put("/roles/{role_id}/permissions", response_model=list[PermissionRead])
async def update_role_permissions(role_id: uuid.UUID, data: RolePermissionsUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> list[PermissionRead]:
    assert_role(user, *ADMIN_ROLES)
    role = await db.get(Role, role_id)
    if not role or role.company_id != user.company_id or role.is_deleted:
        raise HTTPException(404, "Role not found")
    if role.code == RoleCode.SUPER_ADMIN.value and user.role.code != RoleCode.SUPER_ADMIN.value:
        raise HTTPException(403, "Tenant Admin cannot modify Super Admin permissions")

    cleaned_codes = sorted({code.strip() for code in data.permission_codes if code and code.strip()})
    if user.role.code != RoleCode.SUPER_ADMIN.value:
        disallowed = [code for code in cleaned_codes if not has_module_access(user, code.split(".", 1)[0])]
        if disallowed:
            raise HTTPException(
                403,
                f"Cannot grant permissions for modules not enabled in your subscription: {', '.join(disallowed[:5])}",
            )
    before_codes = sorted(permission.code for permission in role.permissions)
    permissions: list[Permission] = []
    for code in cleaned_codes:
        permission = await db.scalar(select(Permission).where(Permission.code == code))
        if not permission:
            permission = Permission(code=code, description=code.replace(".", " ").replace("_", " ").title())
            db.add(permission)
            await db.flush()
        permissions.append(permission)

    role.permissions = permissions
    await audit(
        db,
        user.company_id,
        user.id,
        "roles",
        role.id,
        "update_permissions",
        before={"permission_codes": before_codes},
        after={"permission_codes": cleaned_codes},
        request=request,
        entity_label=role.name,
        description="Role permissions updated",
    )
    await db.commit()
    affected_users = list((await db.scalars(select(User).where(User.company_id == user.company_id, User.role_id == role.id, User.is_active.is_(True), User.is_deleted.is_(False)))).all())
    for affected_user in affected_users:
        await notification_service.notify_user(
            db,
            company_id=user.company_id,
            recipient_user_id=affected_user.id,
            payload=NotificationCreate(
                recipient_user_id=affected_user.id,
                type="permission_changed",
                title="Your permissions changed",
                message=f"Your access permissions were updated for the role {role.name}.",
                severity="warning",
                entity_type="role",
                entity_id=role.id,
                action_url="/admin/users",
            ),
        )
    return [PermissionRead.model_validate(permission, from_attributes=True) for permission in sorted(role.permissions, key=lambda item: item.code)]
