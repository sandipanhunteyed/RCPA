import csv
import uuid
from io import StringIO
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.core.security import hash_password
from app.models.audit import AuditLog
from app.models.master import Doctor, Hospital, Retailer, Territory
from app.models.user import RoleCode, User
from app.repositories.base import Repository
from app.schemas.common import Page
from app.services.audit_service import audit
from app.services.master_csv_service import MASTER_SAMPLE_SPECS, import_metadata_payload, next_doctor_code, normalize_indian_phone, normalize_pincode, sample_csv_response
from app.services.master_upsert_service import normalize_name

ADMIN_ROLES = (RoleCode.ADMIN,)


def _read_item(read_schema: type, item: Any) -> dict[str, Any]:
    return read_schema.model_validate(item).model_dump(mode="json")


def _csv_response(filename: str, rows: list[dict[str, Any]]) -> Response:
    buffer = StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["id", "name", "is_active"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response("\ufeff" + buffer.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f"attachment; filename={filename}"})


def _prepare_values(model: type, payload: dict[str, Any], user: User, partial: bool = False) -> dict[str, Any]:
    values = dict(payload)
    if hasattr(model, "company_id") and not values.get("company_id"):
        values["company_id"] = user.company_id
    if model in {Retailer, Doctor, Hospital} and values.get("name"):
        values["normalized_name"] = normalize_name(values.get("name"))
    if model is Doctor:
        if values.get("doctor_code"):
            values["doctor_code"] = str(values["doctor_code"]).strip().upper()
        for key in ("phone", "alternate_phone"):
            if key in values:
                try:
                    values[key] = normalize_indian_phone(values.get(key))
                except ValueError as exc:
                    raise HTTPException(422, str(exc)) from exc
        if "pincode" in values:
            try:
                values["pincode"] = normalize_pincode(values.get("pincode"))
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
    if model is User:
        password = values.pop("password", None)
        if password:
            values["hashed_password"] = hash_password(password)
    values.pop("password", None)
    return values


def _normalize_headers(row: dict[str, Any]) -> dict[str, str]:
    normalized: dict[str, str] = {}
    for key, value in row.items():
        if key is None:
            continue
        normalized[key.strip().lower()] = "" if value is None else str(value).strip()
    return normalized


def _extract_row_data(create_schema: type, row: dict[str, str]) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    aliases = {
        "territory_id": {"territory", "territory_id"},
        "doctor_code": {"doctor_code", "doctor code"},
        "alternate_phone": {"alternate_phone", "alternate phone"},
        "registration_number": {"registration_number", "registration number"},
    }
    for field_name in create_schema.model_fields:
        variants = {
            field_name.lower(),
            field_name.replace("_", " ").lower(),
            field_name.replace("_", "-").lower(),
        } | aliases.get(field_name, set())
        raw = next((row[name] for name in variants if name in row), None)
        if raw is None or raw == "":
            continue
        if field_name == "is_active":
            payload[field_name] = raw.lower() not in {"false", "0", "no", "inactive"}
        else:
            payload[field_name] = raw
    return payload


async def _find_existing(model: type, db: AsyncSession, user: User, payload: dict[str, Any]) -> Any:
    if hasattr(model, "company_id"):
        stmt = select(model).where(model.company_id == user.company_id, model.is_deleted.is_(False))
    else:
        stmt = select(model).where(model.is_deleted.is_(False))

    if model is Doctor and payload.get("doctor_code"):
        return await db.scalar(stmt.where(model.doctor_code == str(payload["doctor_code"]).strip().upper()))
    if hasattr(model, "code") and payload.get("code"):
        return await db.scalar(stmt.where(model.code == str(payload["code"]).strip()))
    if hasattr(model, "sku") and payload.get("sku"):
        return await db.scalar(stmt.where(model.sku == str(payload["sku"]).strip()))

    if not hasattr(model, "name"):
        return None
    name = str(payload.get("name") or "").strip()
    if not name:
        return None

    if model is Territory:
        area = payload.get("area")
        territory_stmt = stmt.where(model.name.ilike(name))
        if area:
            territory_stmt = territory_stmt.where(model.area.ilike(str(area)))
        return await db.scalar(territory_stmt)

    if model is Doctor:
        normalized_name = normalize_name(name)
        doctor_stmt = stmt.where(model.normalized_name == normalized_name)
        hospital_id = payload.get("hospital_id")
        degree_id = payload.get("degree_id")
        if hospital_id:
            doctor_stmt = doctor_stmt.where(model.hospital_id == hospital_id)
        if degree_id:
            doctor_stmt = doctor_stmt.where(model.degree_id == degree_id)
        return await db.scalar(doctor_stmt)

    return await db.scalar(stmt.where(model.name.ilike(name)))


async def _ensure_unique_doctor_code(db: AsyncSession, user: User, doctor_code: str, existing_id: uuid.UUID | None = None) -> None:
    stmt = select(Doctor).where(Doctor.company_id == user.company_id, Doctor.doctor_code == doctor_code, Doctor.is_deleted.is_(False))
    if existing_id is not None:
        stmt = stmt.where(Doctor.id != existing_id)
    if await db.scalar(stmt):
        raise HTTPException(422, f"Doctor code {doctor_code} already exists")


async def _prepare_doctor_payload(db: AsyncSession, user: User, payload: dict[str, Any], existing_id: uuid.UUID | None = None) -> dict[str, Any]:
    if payload.get("doctor_code"):
        payload["doctor_code"] = str(payload["doctor_code"]).strip().upper()
    elif existing_id is None:
        payload["doctor_code"] = await next_doctor_code(db, user.company_id)
    if payload.get("doctor_code"):
        await _ensure_unique_doctor_code(db, user, payload["doctor_code"], existing_id)
    return payload


def crud_router(path: str, tag: str, model: type, repo: Repository, create_schema: type, update_schema: type, read_schema: type) -> APIRouter:
    router = APIRouter(prefix=path, tags=[tag])

    @router.get("", response_model=Page)
    async def list_items(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
        items, total = await repo.list(db, user.company_id if hasattr(model, "company_id") else None, params.search, params.page, params.size, params.sort, {"is_active": params.is_active})
        return Page(items=[_read_item(read_schema, item) for item in items], total=total, page=params.page, size=params.size)

    @router.get("/export.csv")
    async def export_items(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Response:
        items, _ = await repo.list(db, user.company_id if hasattr(model, "company_id") else None, params.search, 1, 5000, params.sort, {"is_active": params.is_active})
        return _csv_response(f"{tag}.csv", [_read_item(read_schema, item) for item in items])

    @router.get("/sample.csv")
    async def sample_items(user: User = Depends(current_user)) -> Response:
        assert_role(user, *ADMIN_ROLES)
        if tag not in MASTER_SAMPLE_SPECS:
            raise HTTPException(404, "Sample CSV not configured")
        return sample_csv_response(tag)

    @router.get("/import-metadata")
    async def import_metadata(user: User = Depends(current_user)) -> dict[str, Any]:
        assert_role(user, *ADMIN_ROLES)
        if tag not in MASTER_SAMPLE_SPECS:
            raise HTTPException(404, "Import metadata not configured")
        return import_metadata_payload(tag)

    @router.post("/bulk-import")
    async def bulk_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, int]:
        assert_role(user, *ADMIN_ROLES)
        content = (await file.read()).decode("utf-8-sig")
        reader = csv.DictReader(StringIO(content))
        created = 0
        updated = 0
        for source_row in reader:
            row = _normalize_headers(source_row)
            payload = _extract_row_data(create_schema, row)
            if model is User:
                payload.setdefault("password", row.get("password") or "Temp@12345")
            name = str(payload.get("name") or "").strip()
            if hasattr(model, "name") and not name:
                continue
            if model is User and not str(payload.get("email") or "").strip():
                continue

            existing = await _find_existing(model, db, user, payload)
            if model is Doctor:
                payload = await _prepare_doctor_payload(db, user, payload, existing.id if existing else None)

            if existing:
                values = _prepare_values(model, update_schema.model_validate(payload).model_dump(exclude_unset=True, mode="json"), user, partial=True)
                for key, value in values.items():
                    setattr(existing, key, value)
                updated += 1
                continue

            values = _prepare_values(model, create_schema.model_validate(payload).model_dump(mode="json"), user)
            item = model(**values)
            db.add(item)
            created += 1
        await audit(db, user.company_id, user.id, tag, None, "bulk_import", after={"created": created, "updated": updated, "filename": file.filename})
        await db.commit()
        return {"created": created, "updated": updated}

    @router.post("", response_model=read_schema)
    async def create_item(data: create_schema, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        assert_role(user, *ADMIN_ROLES)
        payload = data.model_dump(mode="json")
        if model is Doctor:
            payload = await _prepare_doctor_payload(db, user, payload)
        values = _prepare_values(model, payload, user)
        item = model(**values)
        db.add(item)
        await db.flush()
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, "create", after=payload)
        await db.commit()
        await db.refresh(item)
        return item

    @router.get("/{item_id}", response_model=read_schema)
    async def get_item(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        item = await repo.get(db, item_id, user.company_id if hasattr(model, "company_id") else None)
        if not item:
            raise HTTPException(404, "Record not found")
        return item

    @router.patch("/{item_id}", response_model=read_schema)
    async def update_item(item_id: uuid.UUID, data: update_schema, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        assert_role(user, *ADMIN_ROLES)
        item = await repo.get(db, item_id, user.company_id if hasattr(model, "company_id") else None)
        if not item:
            raise HTTPException(404, "Record not found")
        payload = data.model_dump(exclude_unset=True, mode="json")
        if model is Doctor:
            payload = await _prepare_doctor_payload(db, user, payload, item.id)
        values = _prepare_values(model, payload, user, partial=True)
        before = _read_item(read_schema, item)
        for key, value in values.items():
            setattr(item, key, value)
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, "update", before=before, after=values)
        await db.commit()
        await db.refresh(item)
        return item

    @router.delete("/{item_id}")
    async def delete_item(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
        assert_role(user, *ADMIN_ROLES)
        item = await repo.get(db, item_id, user.company_id if hasattr(model, "company_id") else None)
        if not item:
            raise HTTPException(404, "Record not found")
        if hasattr(item, "is_deleted"):
            item.is_deleted = True
            item.is_active = False
        else:
            await db.delete(item)
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, "delete")
        await db.commit()
        return {"ok": True}

    @router.post("/{item_id}/restore", response_model=read_schema)
    async def restore_item(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        assert_role(user, *ADMIN_ROLES)
        item = await db.get(model, item_id)
        if not item or (hasattr(item, "company_id") and item.company_id != user.company_id):
            raise HTTPException(404, "Record not found")
        if hasattr(item, "is_deleted"):
            item.is_deleted = False
            item.is_active = True
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, "restore")
        await db.commit()
        await db.refresh(item)
        return item

    @router.get("/{item_id}/audit")
    async def audit_history(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
        rows = list((await db.scalars(select(AuditLog).where(AuditLog.entity_type == tag, AuditLog.entity_id == item_id, AuditLog.company_id == user.company_id).order_by(AuditLog.created_at.desc()).limit(100))).all())
        items = [{"id": str(row.id), "action": row.action, "actor_id": str(row.actor_id) if row.actor_id else None, "before": row.before, "after": row.after, "created_at": row.created_at.isoformat()} for row in rows]
        return Page(items=items, total=len(items), page=1, size=100)

    @router.post("/{source_id}/merge/{target_id}")
    async def merge_duplicate(source_id: uuid.UUID, target_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
        assert_role(user, *ADMIN_ROLES)
        if source_id == target_id:
            raise HTTPException(422, "Source and target must be different")
        source = await repo.get(db, source_id, user.company_id if hasattr(model, "company_id") else None)
        target = await repo.get(db, target_id, user.company_id if hasattr(model, "company_id") else None)
        if not source or not target:
            raise HTTPException(404, "Record not found")
        if hasattr(source, "is_deleted"):
            source.is_deleted = True
            source.is_active = False
        await audit(db, getattr(source, "company_id", user.company_id), user.id, tag, source.id, "merge_duplicate", after={"target_id": str(target.id)})
        await db.commit()
        return {"ok": True}

    return router

