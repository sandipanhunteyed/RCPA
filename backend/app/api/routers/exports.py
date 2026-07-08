import uuid
from datetime import date, datetime, time

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.models.survey import EntryStatus, SurveyEntry, SurveyTemplateField
from app.models.user import RoleCode, User
from app.services.export_service import csv_table_response, entries_to_table, xlsx_table_response

router = APIRouter(prefix="/exports", tags=["exports"])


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
    stmt = select(SurveyEntry).where(SurveyEntry.company_id == user.company_id, SurveyEntry.is_deleted.is_(False))
    if user.role.code == RoleCode.FIELD_STAFF.value:
        stmt = stmt.where(SurveyEntry.submitted_by == user.id)
    for col, value in ((SurveyEntry.product_id, product_id), (SurveyEntry.submitted_by, user_id), (SurveyEntry.territory_id, territory_id), (SurveyEntry.status, status)):
        if value is not None:
            stmt = stmt.where(col == value)
    if date_from:
        stmt = stmt.where(SurveyEntry.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        stmt = stmt.where(SurveyEntry.created_at <= datetime.combine(date_to, time.max))
    entries = list((await db.scalars(stmt.order_by(SurveyEntry.created_at))).all())
    template_ids = {entry.template_id for entry in entries}
    fields = list((await db.scalars(select(SurveyTemplateField).where(SurveyTemplateField.template_id.in_(template_ids), SurveyTemplateField.is_active.is_(True)).order_by(SurveyTemplateField.sort_order))).all()) if template_ids else []
    return entries_to_table(entries, fields)


@router.get("/survey-entries.csv")
async def export_csv(product_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, territory_id: uuid.UUID | None = None, status: EntryStatus | None = None, date_from: date | None = None, date_to: date | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    headers, rows = await _table(db, user, product_id, user_id, territory_id, status, date_from, date_to)
    return csv_table_response(headers, rows)


@router.get("/survey-entries.xlsx")
async def export_xlsx(product_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, territory_id: uuid.UUID | None = None, status: EntryStatus | None = None, date_from: date | None = None, date_to: date | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    headers, rows = await _table(db, user, product_id, user_id, territory_id, status, date_from, date_to)
    return xlsx_table_response(headers, rows)