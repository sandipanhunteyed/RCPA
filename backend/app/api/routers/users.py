import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.core.security import hash_password
from app.models.user import RoleCode, User
from app.repositories.masters import user_repo
from app.schemas.common import Page
from app.schemas.master import UserCreate, UserRead, UserUpdate
from app.services.audit_service import audit

router = APIRouter(prefix="/users", tags=["users"])


class ResetPasswordRequest(BaseModel):
    password: str = Field(min_length=6)


@router.get("", response_model=Page)
async def list_users(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN)
    items, total = await user_repo.list(db, user.company_id, params.search, params.page, params.size, params.sort, {"is_active": params.is_active})
    return Page(items=[UserRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.post("", response_model=UserRead)
async def create_user(data: UserCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    values = data.model_dump(exclude={"password"})
    values["company_id"] = user.company_id
    values["hashed_password"] = hash_password(data.password)
    item = User(**values)
    db.add(item)
    await db.flush()
    await audit(db, user.company_id, user.id, "users", item.id, "create", after=data.model_dump(mode="json", exclude={"password"}))
    await db.commit()
    await db.refresh(item)
    return item


@router.get("/{item_id}", response_model=UserRead)
async def get_user(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    return item


@router.patch("/{item_id}", response_model=UserRead)
async def update_user(item_id: uuid.UUID, data: UserUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    values = data.model_dump(exclude_unset=True)
    password = values.pop("password", None)
    if password:
        values["hashed_password"] = hash_password(password)
    for key, value in values.items():
        setattr(item, key, value)
    await audit(db, user.company_id, user.id, "users", item.id, "update", after={k: v for k, v in values.items() if k != "hashed_password"})
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{item_id}")
async def delete_user(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.is_deleted = True
    item.is_active = False
    await audit(db, user.company_id, user.id, "users", item.id, "delete")
    await db.commit()
    return {"ok": True}


@router.post("/{item_id}/reset-password")
async def reset_password(item_id: uuid.UUID, data: ResetPasswordRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.hashed_password = hash_password(data.password)
    await audit(db, user.company_id, user.id, "users", item.id, "reset_password")
    await db.commit()
    return {"ok": True}


@router.post("/{item_id}/activate", response_model=UserRead)
async def activate_user(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.is_active = True
    await audit(db, user.company_id, user.id, "users", item.id, "activate")
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{item_id}/deactivate", response_model=UserRead)
async def deactivate_user(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> User:
    assert_role(user, RoleCode.ADMIN)
    item = await user_repo.get(db, item_id, user.company_id)
    if not item:
        raise HTTPException(404, "User not found")
    item.is_active = False
    await audit(db, user.company_id, user.id, "users", item.id, "deactivate")
    await db.commit()
    await db.refresh(item)
    return item