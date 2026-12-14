import csv
import uuid
from io import StringIO
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.models.audit import AuditLog
from app.models.user import Company, RoleCode, User
from app.repositories.base import Repository
from app.schemas.common import BaseRead, Page
from app.services.audit_service import audit
from app.services.master_csv_service import import_metadata_payload, sample_csv_response
from app.services.master_import_service import load_csv_rows, make_summary, normalize_headers, validate_headers

router = APIRouter(prefix="/companies", tags=["companies"])
repo = Repository(Company)


class CompanyCreate(BaseModel):
    name: str
    code: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst: str | None = None
    pan: str | None = None
    website: str | None = None
    logo_url: str | None = None
    brand_tagline: str | None = None
    primary_color: str | None = None
    is_active: bool = True


class CompanyUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst: str | None = None
    pan: str | None = None
    website: str | None = None
    logo_url: str | None = None
    brand_tagline: str | None = None
    primary_color: str | None = None
    is_active: bool | None = None


class CompanyRead(BaseRead):
    name: str
    code: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst: str | None = None
    pan: str | None = None
    website: str | None = None
    logo_url: str | None = None
    brand_tagline: str | None = None
    primary_color: str | None = None


def _read_company(item: Company) -> dict:
    return CompanyRead.model_validate(item).model_dump(mode="json")


def _csv_response(filename: str, rows: list[dict]) -> Response:
    buffer = StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["id", "name", "code", "is_active"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response("\ufeff" + buffer.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f"attachment; filename={filename}"})


async def _run_company_import(content: str, db: AsyncSession, user: User, persist: bool) -> dict[str, Any]:
    headers, rows = load_csv_rows(content)
    header_errors = validate_headers("companies", headers)
    if header_errors:
        return make_summary(len(rows), 0, 0, 0, 0, len(header_errors), header_errors)

    created = 0
    updated = 0
    skipped = 0
    failed = 0
    valid_rows = 0
    errors: list[dict[str, Any]] = []

    for index, source_row in enumerate(rows, start=2):
        row = normalize_headers(source_row)
        if not any(value for value in row.values()):
            skipped += 1
            continue
        payload = {
            "name": (row.get("name") or "").strip(),
            "code": (row.get("code") or "").strip() or None,
            "phone": (row.get("phone") or "").strip() or None,
            "email": (row.get("email") or "").strip() or None,
            "address": (row.get("address") or "").strip() or None,
            "gst": (row.get("gst") or "").strip() or None,
            "pan": (row.get("pan") or "").strip() or None,
            "website": (row.get("website") or "").strip() or None,
            "is_active": str(row.get("is_active", "true")).lower() not in {"false", "0", "no", "inactive"},
        }
        try:
            validated = CompanyCreate.model_validate(payload).model_dump(mode="json")
        except ValidationError as exc:
            failed += 1
            errors.append({"row": index, "field": "row", "message": str(exc)})
            continue
        existing = None
        if validated.get("code"):
            existing = await db.scalar(select(Company).where(Company.code == validated["code"], Company.is_deleted.is_(False)))
        if existing is None:
            existing = await db.scalar(select(Company).where(Company.name.ilike(validated["name"]), Company.is_deleted.is_(False)))

        valid_rows += 1
        if existing:
            updated += 1
        else:
            created += 1

        if not persist:
            continue

        savepoint = await db.begin_nested()
        try:
            if existing:
                existing.name = validated["name"]
                existing.code = validated.get("code") or existing.code
                existing.phone = validated.get("phone") or existing.phone
                existing.email = validated.get("email") or existing.email
                existing.address = validated.get("address") or existing.address
                existing.gst = validated.get("gst") or existing.gst
                existing.pan = validated.get("pan") or existing.pan
                existing.website = validated.get("website") or existing.website
                existing.is_active = validated["is_active"]
            else:
                db.add(Company(**validated))
            await db.flush()
            await savepoint.commit()
        except Exception as exc:  # pragma: no cover - defensive database safeguard
            await savepoint.rollback()
            failed += 1
            valid_rows -= 1
            if existing:
                updated -= 1
            else:
                created -= 1
            errors.append({"row": index, "field": "row", "message": str(exc)})

    return make_summary(len(rows), valid_rows, created, updated, skipped, failed, errors)


@router.get("", response_model=Page)
async def list_companies(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    assert_role(user, RoleCode.ADMIN)
    items, total = await repo.list(db, None, params.search, params.page, params.size, params.sort, {"is_active": params.is_active, "is_deleted": params.is_deleted})
    return Page(items=[_read_company(item) for item in items], total=total, page=params.page, size=params.size)


@router.get("/export.csv")
async def export_companies(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Response:
    assert_role(user, RoleCode.ADMIN)
    items, _ = await repo.list(db, None, params.search, 1, 5000, params.sort, {"is_active": params.is_active, "is_deleted": params.is_deleted})
    return _csv_response("companies.csv", [_read_company(item) for item in items])


@router.get("/sample.csv")
async def sample_companies(user: User = Depends(current_user)) -> Response:
    assert_role(user, RoleCode.ADMIN)
    return sample_csv_response("companies")


@router.get("/import-metadata")
async def company_import_metadata(user: User = Depends(current_user)) -> dict[str, Any]:
    assert_role(user, RoleCode.ADMIN)
    return import_metadata_payload("companies")


@router.post("/bulk-import/preview")
async def preview_company_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
    assert_role(user, RoleCode.ADMIN)
    content = (await file.read()).decode("utf-8-sig")
    return await _run_company_import(content, db, user, persist=False)


@router.post("/bulk-import/commit")
async def commit_company_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
    assert_role(user, RoleCode.ADMIN)
    content = (await file.read()).decode("utf-8-sig")
    result = await _run_company_import(content, db, user, persist=True)
    await audit(db, user.company_id, user.id, "companies", None, "bulk_import", after={**result, "filename": file.filename})
    await db.commit()
    return result


@router.post("/bulk-import")
async def bulk_import_companies(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
    return await commit_company_import(file=file, db=db, user=user)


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
    if item_id != user.company_id:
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
