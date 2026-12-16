import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.core.security import hash_password
from app.models.user import Company, RoleCode, User
from app.repositories.masters import user_repo
from app.schemas.common import Page
from app.schemas.master import UserCreate, UserRead, UserUpdate
from app.schemas.notification import NotificationCreate
from app.services.audit_service import audit
from app.services.employee_assignment_service import set_primary_manager_assignment, set_primary_territory_assignment
from app.services.hierarchy_snapshot_service import sync_user_geo_from_territory
from app.services.notification_service import notification_service

router = APIRouter(prefix="/users", tags=["users"])


class ResetPasswordRequest(BaseModel):
    password: str = Field(min_length=6)


def _user_snapshot(item: User) -> dict[str, object]:
    return {
        "name": item.name,
        "email": item.email,
        "phone": item.phone,
        "role_id": str(item.role_id) if item.role_id else None,
        "territory_id": str(item.territory_id) if item.territory_id else None,
        "manager_id": str(item.manager_id) if item.manager_id else None,
        "employee_code": item.employee_code,
        "designation_id": str(item.designation_id) if item.designation_id else None,
        "division_id": str(item.division_id) if item.division_id else None,
        "work_type": item.work_type,
        "joining_date": item.joining_date.isoformat() if item.joining_date else None,
        "employment_status": item.employment_status,
        "is_active": item.is_active,
        "is_deleted": item.is_deleted,
    }


@router.get("", response_model=Page)
async def list_users(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN)
    items, total = await user_repo.list(db, user.company_id, params.search, params.page, params.size, params.sort, {"is_active": params.is_active})
    return Page(items=[UserRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.post("", response_model=UserRead)
async def create_user(data: UserCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    company = await db.get(Company, user.company_id)
    if company and company.user_limit and company.user_limit > 0:
        active_users = int(
            (await db.scalar(select(func.count()).select_from(User).where(User.company_id == user.company_id, User.is_deleted.is_(False)))) or 0
        )
        if active_users >= company.user_limit:
            raise HTTPException(403, f"User limit ({company.user_limit}) reached for your {company.subscription_plan} plan")
    values = data.model_dump(exclude={"password", "manager_id", "territory_id"})
    values["company_id"] = user.company_id
    values["hashed_password"] = hash_password(data.password)
    item = User(**values)
    db.add(item)
    await db.flush()
    if data.manager_id is not None:
        await set_primary_manager_assignment(db, actor=user, target_user=item, manager_id=data.manager_id, effective_from=None, request=request, audit_prefix="user")
    if data.territory_id is not None:
        await set_primary_territory_assignment(db, actor=user, target_user=item, territory_id=data.territory_id, effective_from=None, request=request, audit_prefix="user")
    await sync_user_geo_from_territory(db, item)
    await audit(
        db,
        user.company_id,
        user.id,
        "users",
        item.id,
        "create",
        after=data.model_dump(mode="json", exclude={"password"}),
        request=request,
        entity_label=item.name,
        description="User account created",
    )
    await db.commit()
    await db.refresh(item)
    await notification_service.notify_user(
        db,
        company_id=user.company_id,
        recipient_user_id=item.id,
        payload=NotificationCreate(
            recipient_user_id=item.id,
            type="user_created",
            title="Your account is ready",
            message=f"Your RCPA account was created with the role {item.role.code if item.role else 'assigned role'}.",
            severity="success",
            entity_type="user",
            entity_id=item.id,
            action_url="/admin/users",
        ),
    )
    return item


@router.get("/device-locks")
async def list_device_locks(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> list[dict]:
    assert_role(user, RoleCode.ADMIN)
    rows = list(
        (
            await db.scalars(
                select(User).where(User.company_id == user.company_id, User.is_deleted.is_(False)).order_by(User.name.asc())
            )
        ).all()
    )
    return [
        {
            "id": str(u.id),
            "name": u.name,
            "email": u.email,
            "role": u.role.code if u.role else None,
            "registered_device_imei": u.registered_device_imei,
            "device_lock_enabled": u.device_lock_enabled,
        }
        for u in rows
    ]


@router.get("/{item_id}", response_model=UserRead)
async def get_user(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    return item


@router.patch("/{item_id}", response_model=UserRead)
async def update_user(item_id: uuid.UUID, data: UserUpdate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    role_changed = data.role_id is not None and data.role_id != item.role_id
    before = _user_snapshot(item)
    values = data.model_dump(exclude_unset=True, exclude={"password", "manager_id", "territory_id"})
    password = data.password
    if password:
        item.hashed_password = hash_password(password)
    for key, value in values.items():
        setattr(item, key, value)
    if "manager_id" in data.model_fields_set:
        await set_primary_manager_assignment(db, actor=user, target_user=item, manager_id=data.manager_id, effective_from=None, request=request, audit_prefix="user")
    if "territory_id" in data.model_fields_set:
        await set_primary_territory_assignment(db, actor=user, target_user=item, territory_id=data.territory_id, effective_from=None, request=request, audit_prefix="user")
    await sync_user_geo_from_territory(db, item)
    after = _user_snapshot(item)
    await audit(
        db,
        user.company_id,
        user.id,
        "users",
        item.id,
        "update",
        before=before,
        after=after,
        request=request,
        entity_label=item.name,
        description="User account updated",
    )
    await db.commit()
    await db.refresh(item)
    if role_changed:
        await notification_service.notify_user(
            db,
            company_id=user.company_id,
            recipient_user_id=item.id,
            payload=NotificationCreate(
                recipient_user_id=item.id,
                type="role_changed",
                title="Your access role changed",
                message="Your RCPA access role was updated. Please review the screens now available to you.",
                severity="warning",
                entity_type="user",
                entity_id=item.id,
                action_url="/admin/users",
            ),
        )
    return item


@router.delete("/{item_id}")
async def delete_user(item_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    before = _user_snapshot(item)
    item.is_deleted = True
    item.is_active = False
    await audit(db, user.company_id, user.id, "users", item.id, "delete", before=before, after=_user_snapshot(item), request=request, entity_label=item.name, description="User account deleted")
    await db.commit()
    return {"ok": True}


@router.post("/{item_id}/reset-password")
async def reset_password(item_id: uuid.UUID, data: ResetPasswordRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.hashed_password = hash_password(data.password)
    await audit(db, user.company_id, user.id, "users", item.id, "reset_password", request=request, entity_label=item.name, description="User password reset", after={"password": "[REDACTED]"})
    await db.commit()
    await notification_service.notify_user(
        db,
        company_id=user.company_id,
        recipient_user_id=item.id,
        payload=NotificationCreate(
            recipient_user_id=item.id,
            type="password_reset",
            title="Password reset",
            message="Your account password was reset. Please sign in again with the new password.",
            severity="warning",
            entity_type="user",
            entity_id=item.id,
            action_url="/login",
        ),
    )
    return {"ok": True}


@router.post("/{item_id}/activate", response_model=UserRead)
async def activate_user(item_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    before = _user_snapshot(item)
    item.is_active = True
    await audit(db, user.company_id, user.id, "users", item.id, "activate", before=before, after=_user_snapshot(item), request=request, entity_label=item.name, description="User activated")
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{item_id}/deactivate", response_model=UserRead)
async def deactivate_user(item_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    before = _user_snapshot(item)
    item.is_active = False
    await audit(db, user.company_id, user.id, "users", item.id, "deactivate", before=before, after=_user_snapshot(item), request=request, entity_label=item.name, description="User deactivated")
    await db.commit()
    await db.refresh(item)
    return item


class DeviceImeiUpdateRequest(BaseModel):
    registered_device_imei: str | None = Field(default=None, max_length=80)
    device_lock_enabled: bool = True


@router.post("/{item_id}/device-imei")
async def set_user_device_imei(
    item_id: uuid.UUID,
    data: DeviceImeiUpdateRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.registered_device_imei = data.registered_device_imei.strip() if data.registered_device_imei else None
    item.device_lock_enabled = data.device_lock_enabled
    await audit(
        db,
        user.company_id,
        user.id,
        "users",
        item.id,
        "device_imei.updated",
        after={"registered_device_imei": item.registered_device_imei, "device_lock_enabled": item.device_lock_enabled},
        request=request,
        entity_label=item.name,
    )
    await db.commit()
    return {
        "id": str(item.id),
        "name": item.name,
        "registered_device_imei": item.registered_device_imei,
        "device_lock_enabled": item.device_lock_enabled,
    }


@router.post("/{item_id}/reset-device-imei")
async def reset_user_device_imei(
    item_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.registered_device_imei = None
    await audit(
        db,
        user.company_id,
        user.id,
        "users",
        item.id,
        "device_imei.reset",
        after={"registered_device_imei": None},
        request=request,
        entity_label=item.name,
    )
    await db.commit()
    return {"id": str(item.id), "name": item.name, "registered_device_imei": None, "device_lock_enabled": item.device_lock_enabled}
