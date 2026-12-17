import csv
import uuid
from collections.abc import Awaitable, Callable
from datetime import date, time
from decimal import Decimal
from io import BytesIO, StringIO
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session, has_permission
from app.core.security import hash_password
from app.models.audit import AuditLog
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.models.leave import Holiday
from app.models.master import Competitor, Doctor, Hospital, Retailer, Territory
from app.models.user import RoleCode, User
from app.repositories.base import Repository
from app.schemas.common import Page
from app.services.audit_service import audit
from app.services.master_csv_service import MASTER_SAMPLE_SPECS, import_metadata_payload, next_doctor_code, normalize_indian_phone, normalize_pincode, sample_csv_response
from app.services.master_import_service import load_csv_rows, make_summary, normalize_headers, preview_token_for_content, resolve_import_relations, validate_headers, verify_preview_token, ImportValidationError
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


def _xlsx_response(filename: str, rows: list[dict[str, Any]]) -> Response:
    from openpyxl import Workbook
    from openpyxl.styles import Font

    wb = Workbook()
    ws = wb.active
    ws.title = "Export"
    fieldnames = list(rows[0].keys()) if rows else ["id", "name", "is_active"]
    ws.append(fieldnames)
    for cell in ws[1]:
        cell.font = Font(bold=True)
    for row in rows:
        ws.append([str(row.get(k)) if isinstance(row.get(k), (list, dict)) else row.get(k) for k in fieldnames])
    buf = BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _decode_upload_to_csv_text(raw: bytes, filename: str | None) -> str:
    fname = (filename or "").lower()
    if fname.endswith((".xlsx", ".xlsm")) or raw[:4] == b"PK\x03\x04":
        from openpyxl import load_workbook

        wb = load_workbook(BytesIO(raw), read_only=True, data_only=True)
        ws = wb.active
        out = StringIO()
        writer = csv.writer(out)
        for row in ws.iter_rows(values_only=True):
            if any(cell is not None and str(cell).strip() != "" for cell in row):
                writer.writerow(["" if cell is None else str(cell) for cell in row])
        return out.getvalue()
    return raw.decode("utf-8-sig")


def _prepare_values(model: type, payload: dict[str, Any], user: User, partial: bool = False) -> dict[str, Any]:
    values = dict(payload)
    if hasattr(model, "company_id") and not values.get("company_id"):
        values["company_id"] = user.company_id
    if model in {Retailer, Doctor, Hospital} and values.get("name"):
        values["normalized_name"] = normalize_name(values.get("name"))
    for code_field in ("retailer_code", "competitor_code", "hospital_code", "code", "sku"):
        if code_field in values and values.get(code_field) is not None:
            text = str(values[code_field]).strip()
            values[code_field] = text or None
    for price_field in ("mrp", "ptr", "pts"):
        if price_field in values and values.get(price_field) is not None and values.get(price_field) != "":
            if Decimal(str(values[price_field])) < 0:
                raise HTTPException(422, f"{price_field.upper()} cannot be negative")
    if model in {Retailer, Hospital, Doctor}:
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
    if model is Doctor:
        if values.get("doctor_code"):
            values["doctor_code"] = str(values["doctor_code"]).strip().upper()
    if model is User:
        password = values.pop("password", None)
        if password:
            values["hashed_password"] = hash_password(password)
    if model is DoctorPracticeSchedule:
        for key in ("start_time", "end_time"):
            if isinstance(values.get(key), str):
                values[key] = time.fromisoformat(values[key])
        for key in ("valid_from", "valid_to"):
            if isinstance(values.get(key), str):
                values[key] = date.fromisoformat(values[key])
    values.pop("password", None)
    return values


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
    if "name" not in payload and "area" in row and row.get("area") and hasattr(create_schema, "model_fields") and "name" in create_schema.model_fields:
        payload["name"] = row.get("area")
    return payload


async def _find_existing(model: type, db: AsyncSession, user: User, payload: dict[str, Any]) -> Any:
    if hasattr(model, "company_id"):
        stmt = select(model).where(model.company_id == user.company_id, model.is_deleted.is_(False))
    else:
        stmt = select(model).where(model.is_deleted.is_(False))

    if model is Doctor and payload.get("doctor_code"):
        return await db.scalar(stmt.where(model.doctor_code == str(payload["doctor_code"]).strip().upper()))
    if model is Retailer and payload.get("retailer_code"):
        return await db.scalar(stmt.where(model.retailer_code == str(payload["retailer_code"]).strip()))
    if model is Competitor and payload.get("competitor_code"):
        return await db.scalar(stmt.where(model.competitor_code == str(payload["competitor_code"]).strip()))
    if model is Hospital and payload.get("hospital_code"):
        return await db.scalar(stmt.where(model.hospital_code == str(payload["hospital_code"]).strip()))
    if hasattr(model, "code") and payload.get("code"):
        return await db.scalar(stmt.where(model.code == str(payload["code"]).strip()))
    if hasattr(model, "sku") and payload.get("sku"):
        return await db.scalar(stmt.where(model.sku == str(payload["sku"]).strip()))

    if model is DoctorPracticeLocation:
        doctor_id = payload.get("doctor_id")
        if not doctor_id:
            return None
        location_stmt = stmt.where(model.doctor_id == doctor_id, model.location_type == payload.get("location_type"))
        if payload.get("hospital_id"):
            location_stmt = location_stmt.where(model.hospital_id == payload["hospital_id"])
        if payload.get("retailer_id"):
            location_stmt = location_stmt.where(model.retailer_id == payload["retailer_id"])
        if payload.get("clinic_name"):
            location_stmt = location_stmt.where(model.clinic_name.ilike(str(payload["clinic_name"]).strip()))
        return await db.scalar(location_stmt)

    if model is DoctorPracticeSchedule:
        practice_location_id = payload.get("practice_location_id")
        start_raw = payload.get("start_time")
        end_raw = payload.get("end_time")
        if practice_location_id is None or payload.get("day_of_week") is None or start_raw is None or end_raw is None:
            return None
        start_val = time.fromisoformat(start_raw) if isinstance(start_raw, str) else start_raw
        end_val = time.fromisoformat(end_raw) if isinstance(end_raw, str) else end_raw
        schedule_stmt = stmt.where(
            model.practice_location_id == practice_location_id,
            model.day_of_week == payload.get("day_of_week"),
            model.start_time == start_val,
            model.end_time == end_val,
        )
        return await db.scalar(schedule_stmt)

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

    if model is Beat:
        beat_stmt = stmt.where(model.name.ilike(name))
        territory_id = payload.get("territory_id")
        if territory_id:
            beat_stmt = beat_stmt.where(model.territory_id == territory_id)
        return await db.scalar(beat_stmt)

    if model is Holiday:
        # Holiday names legitimately repeat year over year (e.g. "Diwali") -- matching by name
        # alone would silently overwrite an unrelated year's row. Match by name + date together.
        raw_date = payload.get("holiday_date")
        if not raw_date:
            return None
        holiday_date = date.fromisoformat(raw_date) if isinstance(raw_date, str) else raw_date
        return await db.scalar(stmt.where(model.name.ilike(name), model.holiday_date == holiday_date))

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


def crud_router(
    path: str,
    tag: str,
    model: type,
    repo: Repository,
    create_schema: type,
    update_schema: type,
    read_schema: type,
    extra_validate: Callable[[AsyncSession, User, dict[str, Any]], Awaitable[None]] | None = None,
    after_create: Callable[[AsyncSession, User, Any], Awaitable[None]] | None = None,
    after_update: Callable[[AsyncSession, User, Any, dict[str, Any]], Awaitable[None]] | None = None,
) -> APIRouter:
    router = APIRouter(prefix=path, tags=[tag])
    entity_code = model.__name__.lower()

    async def _run_bulk_import(content: str, db: AsyncSession, user: User, persist: bool) -> dict[str, Any]:
        headers, rows = load_csv_rows(content)
        header_errors = validate_headers(tag, headers)
        if header_errors:
            return make_summary(len(rows), 0, 0, 0, 0, len(header_errors), header_errors, preview_token=None if persist else preview_token_for_content(actor=user, master_key=tag, content=content))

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
            payload = _extract_row_data(create_schema, row)
            if model is User:
                payload.setdefault("password", row.get("password") or "Temp@12345")

            relation_payload, relation_errors = await resolve_import_relations(db, user, model, payload, row)
            payload = relation_payload
            if relation_errors:
                failed += 1
                errors.extend({"row": index, **error} for error in relation_errors)
                continue

            try:
                existing = await _find_existing(model, db, user, payload)
                if model is Doctor:
                    payload = await _prepare_doctor_payload(db, user, payload, existing.id if existing else None)
                schema_cls = update_schema if existing else create_schema
                validated = schema_cls.model_validate(payload).model_dump(exclude_unset=bool(existing), mode="json")
                values = _prepare_values(model, validated, user, partial=bool(existing))
                if extra_validate:
                    await extra_validate(db, user, values)
            except (ValidationError, HTTPException, ValueError) as exc:
                failed += 1
                message = exc.detail if isinstance(exc, HTTPException) else str(exc)
                errors.append({"row": index, "field": "row", "message": message})
                continue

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
                    for key, value in values.items():
                        setattr(existing, key, value)
                else:
                    item = model(**values)
                    db.add(item)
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

        return make_summary(len(rows), valid_rows, created, updated, skipped, failed, errors, preview_token=None if persist else preview_token_for_content(actor=user, master_key=tag, content=content))

    GATED_MASTERS = {"products", "retailers", "doctors", "hospitals", "competitors", "territories"}

    @router.get("", response_model=Page)
    async def list_items(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
        if tag in GATED_MASTERS and not has_permission(user, f"{tag}.view"):
            raise HTTPException(403, f"Missing permission: {tag}.view")
        items, total = await repo.list(
            db, user.company_id if hasattr(model, "company_id") else None, params.search, params.page, params.size, params.sort,
            {"is_active": params.is_active, "is_deleted": params.is_deleted},
        )
        return Page(items=[_read_item(read_schema, item) for item in items], total=total, page=params.page, size=params.size)

    @router.get("/export.csv")
    async def export_items(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Response:
        if tag in GATED_MASTERS and not has_permission(user, f"{tag}.export", f"{tag}.view"):
            raise HTTPException(403, f"Missing permission: {tag}.export")
        items, _ = await repo.list(
            db, user.company_id if hasattr(model, "company_id") else None, params.search, 1, 5000, params.sort,
            {"is_active": params.is_active, "is_deleted": params.is_deleted},
        )
        rows = [_read_item(read_schema, item) for item in items]
        await audit(db, user.company_id, user.id, tag, None, f"{entity_code}.exported", after={"row_count": len(rows)})
        await db.commit()
        return _csv_response(f"{tag}.csv", rows)

    @router.get("/export.xlsx")
    async def export_items_xlsx(params: ListParams = Depends(), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Response:
        if tag in GATED_MASTERS and not has_permission(user, f"{tag}.export", f"{tag}.view"):
            raise HTTPException(403, f"Missing permission: {tag}.export")
        items, _ = await repo.list(
            db, user.company_id if hasattr(model, "company_id") else None, params.search, 1, 5000, params.sort,
            {"is_active": params.is_active, "is_deleted": params.is_deleted},
        )
        rows = [_read_item(read_schema, item) for item in items]
        await audit(db, user.company_id, user.id, tag, None, f"{entity_code}.exported_xlsx", after={"row_count": len(rows)})
        await db.commit()
        return _xlsx_response(f"{tag}.xlsx", rows)

    @router.get("/sample.csv")
    async def sample_items(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Response:
        assert_role(user, *ADMIN_ROLES)
        if tag not in MASTER_SAMPLE_SPECS:
            raise HTTPException(404, "Sample CSV not configured")
        await audit(db, user.company_id, user.id, tag, None, f"{entity_code}.sample_downloaded", entity_label=f"{tag} sample csv")
        await db.commit()
        return sample_csv_response(tag)

    @router.get("/import-metadata")
    async def import_metadata(user: User = Depends(current_user)) -> dict[str, Any]:
        assert_role(user, *ADMIN_ROLES)
        if tag not in MASTER_SAMPLE_SPECS:
            raise HTTPException(404, "Import metadata not configured")
        return import_metadata_payload(tag)

    @router.post("/bulk-import/preview")
    async def preview_bulk_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
        assert_role(user, *ADMIN_ROLES)
        content = _decode_upload_to_csv_text(await file.read(), file.filename)
        result = await _run_bulk_import(content, db, user, persist=False)
        await audit(db, user.company_id, user.id, tag, None, f"{entity_code}.import_previewed", after={**result, "filename": file.filename})
        await db.commit()
        return result

    @router.post("/bulk-import/commit")
    async def commit_bulk_import(file: UploadFile = File(...), preview_token: str | None = Form(default=None), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
        assert_role(user, *ADMIN_ROLES)
        content = _decode_upload_to_csv_text(await file.read(), file.filename)
        if preview_token:
            try:
                verify_preview_token(actor=user, master_key=tag, content=content, token=preview_token)
            except ImportValidationError as exc:
                raise HTTPException(422, str(exc)) from exc
        result = await _run_bulk_import(content, db, user, persist=True)
        await audit(db, user.company_id, user.id, tag, None, f"{entity_code}.imported", after={**result, "filename": file.filename})
        await db.commit()
        return result

    @router.post("/bulk-import")
    async def bulk_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
        return await commit_bulk_import(file=file, db=db, user=user)

    @router.post("", response_model=read_schema)
    async def create_item(data: create_schema, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        if not (user.role and user.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}) and not has_permission(user, f"{tag}.create"):
            raise HTTPException(403, f"Missing permission: {tag}.create")
        payload = data.model_dump(mode="json")
        if model is Doctor:
            payload = await _prepare_doctor_payload(db, user, payload)
        if extra_validate:
            await extra_validate(db, user, payload)
        duplicate = await _find_existing(model, db, user, payload)
        if duplicate:
            raise HTTPException(409, f"A matching {entity_code} record already exists")
        values = _prepare_values(model, payload, user)
        item = model(**values)
        db.add(item)
        await db.flush()
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, f"{entity_code}.created", after=payload)
        await db.commit()
        await db.refresh(item)
        if after_create:
            await after_create(db, user, item)
        return item

    @router.get("/{item_id}", response_model=read_schema)
    async def get_item(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        if tag in GATED_MASTERS and not has_permission(user, f"{tag}.view"):
            raise HTTPException(403, f"Missing permission: {tag}.view")
        item = await repo.get(db, item_id, user.company_id if hasattr(model, "company_id") else None)
        if not item:
            raise HTTPException(404, "Record not found")
        return item

    @router.patch("/{item_id}", response_model=read_schema)
    async def update_item(item_id: uuid.UUID, data: update_schema, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Any:
        if not (user.role and user.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}) and not has_permission(user, f"{tag}.edit"):
            raise HTTPException(403, f"Missing permission: {tag}.edit")
        item = await repo.get(db, item_id, user.company_id if hasattr(model, "company_id") else None)
        if not item:
            raise HTTPException(404, "Record not found")
        payload = data.model_dump(exclude_unset=True, mode="json")
        if model is Doctor:
            payload = await _prepare_doctor_payload(db, user, payload, item.id)
        merged = {**_read_item(read_schema, item), **payload}
        if extra_validate:
            await extra_validate(db, user, merged)
        duplicate = await _find_existing(model, db, user, merged)
        if duplicate and duplicate.id != item.id:
            raise HTTPException(409, f"A matching {entity_code} record already exists")
        values = _prepare_values(model, payload, user, partial=True)
        before = _read_item(read_schema, item)
        for key, value in values.items():
            setattr(item, key, value)
        if after_update:
            # Runs before commit, in the same transaction, so it can set additional
            # server-derived fields on `item` (e.g. GPS capture metadata) that the client's
            # own payload never sent -- unlike `extra_validate` above, which only sees a
            # throwaway merged dict that never reaches `_prepare_values`.
            await after_update(db, user, item, values)
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, f"{entity_code}.updated", before=before, after=values)
        await db.commit()
        await db.refresh(item)
        return item

    @router.delete("/{item_id}")
    async def delete_item(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
        if not (user.role and user.role.code in {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}) and not has_permission(user, f"{tag}.delete"):
            raise HTTPException(403, f"Missing permission: {tag}.delete")
        item = await repo.get(db, item_id, user.company_id if hasattr(model, "company_id") else None)
        if not item:
            raise HTTPException(404, "Record not found")
        if hasattr(item, "is_deleted"):
            item.is_deleted = True
            item.is_active = False
        else:
            await db.delete(item)
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, f"{entity_code}.deactivated", entity_label=getattr(item, "name", None))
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
        await audit(db, getattr(item, "company_id", user.company_id), user.id, tag, item.id, f"{entity_code}.activated", entity_label=getattr(item, "name", None))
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
