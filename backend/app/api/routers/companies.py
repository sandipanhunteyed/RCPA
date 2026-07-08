import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.models.user import Company, RoleCode, User
from app.repositories.base import Repository
from app.schemas.common import BaseRead, Page
from app.services.audit_service import audit

router = APIRouter(prefix="/companies", tags=["companies"])
repo = Repository(Company)


class CompanyCreate(BaseModel):
    name: str
    code: str | None = None
    is_active: bool = True


class CompanyUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    is_active: bool | None = None


class CompanyRead(BaseRead):
    name: str
    code: str | None = None


@router.get("", response_model=Page)
async def list_companies(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN)
    items, total = await repo.list(db, None, params.search, params.page, params.size, params.sort, {"is_active": params.is_active})
    return Page(items=[CompanyRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.post("", response_model=CompanyRead)
async def create_company(data: CompanyCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    assert_role(user, RoleCode.ADMIN)
    item = Company(**data.model_dump())
    db.add(item)
    await db.flush()
    await audit(db, item.id, user.id, "companies", item.id, "create", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(item)
    return item


@router.get("/{item_id}", response_model=CompanyRead)
async def get_company(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    assert_role(user, RoleCode.ADMIN)
    item = await repo.get(db, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    return item


@router.patch("/{item_id}", response_model=CompanyRead)
async def update_company(item_id: uuid.UUID, data: CompanyUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    assert_role(user, RoleCode.ADMIN)
    item = await repo.get(db, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    await audit(db, item.id, user.id, "companies", item.id, "update", after=data.model_dump(exclude_unset=True, mode="json"))
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{item_id}")
async def delete_company(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    item = await repo.get(db, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    item.is_deleted = True
    item.is_active = False
    await audit(db, item.id, user.id, "companies", item.id, "delete")
    await db.commit()
    return {"ok": True}