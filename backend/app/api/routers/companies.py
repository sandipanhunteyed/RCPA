import csv
import uuid
from io import StringIO

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.models.audit import AuditLog
from app.models.user import Company, RoleCode, User
from app.repositories.base import Repository
from app.schemas.common import BaseRead, Page
from app.services.audit_service import audit
from app.services.master_csv_service import import_metadata_payload, sample_csv_response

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


def _read_company(item: Company) -> dict:
    return CompanyRead.model_validate(item).model_dump(mode="json")


def _csv_response(filename: str, rows: list[dict]) -> Response:
    buffer = StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["id", "name", "code", "is_active"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response("\ufeff" + buffer.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f"attachment; filename={filename}"})


@router.get("", response_model=Page)
async def list_companies(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN)
    items, total = await repo.list(db, None, params.search, params.page, params.size, params.sort, {"is_active": params.is_active})
    return Page(items=[_read_company(item) for item in items], total=total, page=params.page, size=params.size)


@router.get("/export.csv")
async def export_companies(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Response:
    assert_role(user, RoleCode.ADMIN)
    items, _ = await repo.list(db, None, params.search, 1, 5000, params.sort, {"is_active": params.is_active})
    return _csv_response("companies.csv", [_read_company(item) for item in items])


@router.get("/sample.csv")
async def sample_companies(user: User = Depends(current_user)) -> Response:
    assert_role(user, RoleCode.ADMIN)
    return sample_csv_response("companies")


@router.get("/import-metadata")
async def company_import_metadata(user: User = Depends(current_user)) -> dict[str, str | list[str]]:
    assert_role(user, RoleCode.ADMIN)
    return import_metadata_payload("companies")


@router.post("/bulk-import")
async def bulk_import_companies(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, int]:
    assert_role(user, RoleCode.ADMIN)
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(StringIO(content))
    created = 0
    updated = 0
    for row in reader:
        name = (row.get("name") or row.get("Name") or "").strip()
        if not name:
            continue
        code = (row.get("code") or row.get("Code") or "").strip() or None
        existing = None
        if code:
            existing = await db.scalar(select(Company).where(Company.code == code, Company.is_deleted.is_(False)))
        if existing is None:
            existing = await db.scalar(select(Company).where(Company.name.ilike(name), Company.is_deleted.is_(False)))
        is_active = str(row.get("is_active", "true")).lower() not in {"false", "0", "no", "inactive"}
        if existing:
            existing.name = name
            existing.code = code or existing.code
            existing.is_active = is_active
            updated += 1
            continue
        db.add(Company(name=name, code=code, is_active=is_active))
        created += 1
    await audit(db, user.company_id, user.id, "companies", None, "bulk_import", after={"created": created, "updated": updated, "filename": file.filename})
    await db.commit()
    return {"created": created, "updated": updated}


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
    before = _read_company(item)
    values = data.model_dump(exclude_unset=True)
    for key, value in values.items():
        setattr(item, key, value)
    await audit(db, item.id, user.id, "companies", item.id, "update", before=before, after=values)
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


@router.post("/{item_id}/restore", response_model=CompanyRead)
async def restore_company(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    assert_role(user, RoleCode.ADMIN)
    item = await db.get(Company, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    item.is_deleted = False
    item.is_active = True
    await audit(db, item.id, user.id, "companies", item.id, "restore")
    await db.commit()
    await db.refresh(item)
    return item


@router.get("/{item_id}/audit")
async def audit_history(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN)
    rows = list((await db.scalars(select(AuditLog).where(AuditLog.entity_type == "companies", AuditLog.entity_id == item_id).order_by(AuditLog.created_at.desc()).limit(100))).all())
    items = [{"id": str(row.id), "action": row.action, "actor_id": str(row.actor_id) if row.actor_id else None, "before": row.before, "after": row.after, "created_at": row.created_at.isoformat()} for row in rows]
    return Page(items=items, total=len(items), page=1, size=100)


@router.post("/{source_id}/merge/{target_id}")
async def merge_company(source_id: uuid.UUID, target_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    assert_role(user, RoleCode.ADMIN)
    if source_id == target_id:
        raise HTTPException(422, "Source and target must be different")
    source = await repo.get(db, source_id)
    target = await repo.get(db, target_id)
    if not source or not target:
        raise HTTPException(404, "Company not found")
    source.is_deleted = True
    source.is_active = False
    await audit(db, source.id, user.id, "companies", source.id, "merge_duplicate", after={"target_id": str(target.id)})
    await db.commit()
    return {"ok": True}

