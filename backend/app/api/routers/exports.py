import uuid
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import current_user, db_session
from app.models.master import Product
from app.models.survey import EntryStatus, SurveyEntry, SurveyTemplate, SurveyTemplateField
from app.models.user import RoleCode, User
from app.schemas.notification import NotificationCreate
from app.schemas.survey_entry import EntryValueIn, SurveyEntryCreate
from app.services.export_service import csv_table_response, entries_to_table, normalize_sheet_name, parse_rcpa_workbook, product_sheet_name, rcpa_workbook_response, xlsx_table_response
from app.services.notification_service import notification_service
from app.services.survey_entry_service import create_entry
from app.services.survey_entry_summary_service import serialize_entries

router = APIRouter(prefix="/exports", tags=["exports"])


def _matches_text(value: str | None, search: str) -> bool:
    return search in (value or "").lower()


async def _entries(
    db: AsyncSession,
    user: User,
    product_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    status: EntryStatus | None,
    date_from: date | None,
    date_to: date | None,
) -> list[SurveyEntry]:
    stmt = select(SurveyEntry).options(selectinload(SurveyEntry.values)).where(SurveyEntry.company_id == user.company_id, SurveyEntry.is_deleted.is_(False))
    if user.role.code == RoleCode.FIELD_STAFF.value:
        stmt = stmt.where(SurveyEntry.submitted_by == user.id)
    for col, value in ((SurveyEntry.product_id, product_id), (SurveyEntry.submitted_by, user_id), (SurveyEntry.territory_id, territory_id), (SurveyEntry.status, status)):
        if value is not None:
            stmt = stmt.where(col == value)
    if date_from:
        stmt = stmt.where(SurveyEntry.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        stmt = stmt.where(SurveyEntry.created_at <= datetime.combine(date_to, time.max))
    return list((await db.scalars(stmt.order_by(SurveyEntry.created_at))).all())


async def _table(
    db: AsyncSession,
    user: User,
    product_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    status: EntryStatus | None,
    date_from: date | None,
    date_to: date | None,
) -> tuple[list[str], list[list]]:
    entries = await _entries(db, user, product_id, user_id, territory_id, status, date_from, date_to)
    template_ids = {entry.template_id for entry in entries}
    fields = list((await db.scalars(select(SurveyTemplateField).where(SurveyTemplateField.template_id.in_(template_ids), SurveyTemplateField.is_active.is_(True)).order_by(SurveyTemplateField.sort_order))).all()) if template_ids else []
    return entries_to_table(entries, fields)


async def _products_and_targets(db: AsyncSession, user: User) -> tuple[list[Product], dict[uuid.UUID, int]]:
    products = list((await db.scalars(select(Product).where(Product.company_id == user.company_id, Product.is_deleted.is_(False)).order_by(Product.created_at))).all())
    templates = list((await db.scalars(select(SurveyTemplate).where(SurveyTemplate.company_id == user.company_id, SurveyTemplate.is_deleted.is_(False), SurveyTemplate.is_active.is_(True)))).all())
    target_rows = {template.product_id: template.target_count for template in templates}
    return products, target_rows


async def _admin_export_table(
    db: AsyncSession,
    user: User,
    product_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    status: EntryStatus | None,
    date_from: date | None,
    date_to: date | None,
    search: str | None = None,
    retailer: str | None = None,
    doctor: str | None = None,
    area: str | None = None,
) -> tuple[list[str], list[list]]:
    entries = await _entries(db, user, product_id, user_id, territory_id, status, date_from, date_to)
    payloads = await serialize_entries(db, entries)

    search_value = (search or "").strip().lower()
    retailer_value = (retailer or "").strip().lower()
    doctor_value = (doctor or "").strip().lower()
    area_value = (area or "").strip().lower()

    def include(item: dict) -> bool:
        if retailer_value and not (_matches_text(item.get("retailer_name"), retailer_value) or _matches_text(item.get("retailer_phone"), retailer_value)):
            return False
        if doctor_value and not (_matches_text(item.get("doctor_name"), doctor_value) or _matches_text(item.get("doctor_code"), doctor_value) or _matches_text(item.get("doctor_phone"), doctor_value)):
            return False
        if area_value and not (_matches_text(item.get("area_name"), area_value) or _matches_text(item.get("city"), area_value)):
            return False
        if search_value:
            haystacks = [
                item.get("display_reference"),
                item.get("product_name"),
                item.get("retailer_name"),
                item.get("retailer_phone"),
                item.get("doctor_name"),
                item.get("doctor_code"),
                item.get("doctor_phone"),
                item.get("hospital_name"),
                item.get("submitted_by_name"),
                item.get("submitted_by_email"),
                item.get("area_name"),
            ]
            if not any(_matches_text(value, search_value) for value in haystacks):
                return False
        return True

    filtered = [item for item in payloads if include(item)]
    headers = ["Reference", "Product", "Retailer", "Retailer Phone", "Doctor", "Doctor Code", "Doctor Phone", "Hospital", "Area", "Submitted By", "Submitted At", "Status", "Captured Fields"]
    rows = [
        [
            item.get("display_reference"),
            item.get("product_name"),
            item.get("retailer_name"),
            item.get("retailer_phone"),
            item.get("doctor_name"),
            item.get("doctor_code"),
            item.get("doctor_phone"),
            item.get("hospital_name"),
            item.get("area_name"),
            item.get("submitted_by_name"),
            item.get("submitted_at").isoformat() if item.get("submitted_at") else None,
            item.get("status"),
            f"{item.get('captured_fields_count') or 0} / {item.get('total_fields_count') or 0}",
        ]
        for item in filtered
    ]
    return headers, rows


@router.get("/survey-entries.csv")
async def export_csv(product_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, territory_id: uuid.UUID | None = None, status: EntryStatus | None = None, date_from: date | None = None, date_to: date | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    headers, rows = await _table(db, user, product_id, user_id, territory_id, status, date_from, date_to)
    return csv_table_response(headers, rows)


@router.get("/survey-entries.xlsx")
async def export_xlsx(product_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, territory_id: uuid.UUID | None = None, status: EntryStatus | None = None, date_from: date | None = None, date_to: date | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    products, target_rows = await _products_and_targets(db, user)
    entries = await _entries(db, user, product_id, user_id, territory_id, status, date_from, date_to)
    entries_by_product: dict[uuid.UUID, list[SurveyEntry]] = {product.id: [] for product in products}
    for entry in entries:
        entries_by_product.setdefault(entry.product_id, []).append(entry)
    return rcpa_workbook_response(products, entries_by_product, target_rows)


@router.get("/survey-entries-admin.csv")
async def export_admin_csv(product_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, territory_id: uuid.UUID | None = None, status: EntryStatus | None = None, retailer: str | None = None, doctor: str | None = None, area: str | None = None, search: str | None = None, date_from: date | None = None, date_to: date | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    headers, rows = await _admin_export_table(db, user, product_id, user_id, territory_id, status, date_from, date_to, search=search, retailer=retailer, doctor=doctor, area=area)
    return csv_table_response(headers, rows)


@router.get("/survey-entries-admin.xlsx")
async def export_admin_xlsx(product_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, territory_id: uuid.UUID | None = None, status: EntryStatus | None = None, retailer: str | None = None, doctor: str | None = None, area: str | None = None, search: str | None = None, date_from: date | None = None, date_to: date | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    headers, rows = await _admin_export_table(db, user, product_id, user_id, territory_id, status, date_from, date_to, search=search, retailer=retailer, doctor=doctor, area=area)
    return xlsx_table_response(headers, rows)


@router.get("/survey-entries.sample.xlsx")
async def sample_xlsx(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    products, target_rows = await _products_and_targets(db, user)
    return rcpa_workbook_response(products, {}, target_rows, filename="rcpa-import-sample.xlsx")


@router.post("/survey-entries.import.xlsx")
async def import_xlsx(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    if not file.filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(422, "Upload an Excel .xlsx workbook")
    try:
        products, _ = await _products_and_targets(db, user)
        product_by_sheet = {}
        for product in products:
            product_by_sheet[normalize_sheet_name(product.name)] = product
            product_by_sheet[normalize_sheet_name(product_sheet_name(product.name))] = product
        templates = list((await db.scalars(select(SurveyTemplate).where(SurveyTemplate.company_id == user.company_id, SurveyTemplate.is_deleted.is_(False), SurveyTemplate.is_active.is_(True)))).all())
        template_by_product = {template.product_id: template for template in templates}
        workbook = parse_rcpa_workbook(await file.read())
        summary = {"products_processed": 0, "rows_imported": 0, "rows_skipped": 0, "errors": []}
        for sheet_name, rows in workbook.items():
            product = product_by_sheet.get(normalize_sheet_name(sheet_name))
            if not product:
                summary["rows_skipped"] += len(rows)
                summary["errors"].append({"sheet": sheet_name, "row": None, "error": "Unknown product sheet"})
                continue
            template = template_by_product.get(product.id)
            if not template:
                summary["rows_skipped"] += len(rows)
                summary["errors"].append({"sheet": sheet_name, "row": None, "error": "No active survey template for product"})
                continue
            summary["products_processed"] += 1
            for index, row in enumerate(rows, start=1):
                try:
                    values = [EntryValueIn(field_key=key, value=(row.get(key) if key != "no" else row.get(key) or index)) for key in row.keys()]
                    await create_entry(db, user, SurveyEntryCreate(product_id=product.id, template_id=template.id, status=EntryStatus.DRAFT, values=values))
                    summary["rows_imported"] += 1
                except Exception as exc:
                    await db.rollback()
                    summary["rows_skipped"] += 1
                    summary["errors"].append({"sheet": sheet_name, "row": index, "error": str(getattr(exc, "detail", exc))})
        await notification_service.notify_user(
            db,
            company_id=user.company_id,
            recipient_user_id=user.id,
            payload=NotificationCreate(
                recipient_user_id=user.id,
                type="import_completed",
                title="Survey import completed",
                message=f"Import finished. Imported {summary['rows_imported']} rows, skipped {summary['rows_skipped']} rows, with {len(summary['errors'])} errors.",
                severity="success" if not summary["errors"] else "warning",
                entity_type="import",
                action_url="/survey",
            ),
        )
        return summary
    except HTTPException as exc:
        await notification_service.notify_user(
            db,
            company_id=user.company_id,
            recipient_user_id=user.id,
            payload=NotificationCreate(
                recipient_user_id=user.id,
                type="import_failed",
                title="Survey import failed",
                message=f"Import could not be completed: {exc.detail}",
                severity="error",
                entity_type="import",
                action_url="/survey",
            ),
        )
        raise
    except Exception:
        await notification_service.notify_user(
            db,
            company_id=user.company_id,
            recipient_user_id=user.id,
            payload=NotificationCreate(
                recipient_user_id=user.id,
                type="import_failed",
                title="Survey import failed",
                message="Import could not be completed because of an unexpected workbook processing error.",
                severity="error",
                entity_type="import",
                action_url="/survey",
            ),
        )
        raise HTTPException(500, "Survey import failed")
