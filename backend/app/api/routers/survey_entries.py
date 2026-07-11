import uuid
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import ListParams, current_user, db_session
from app.models.survey import EntryStatus, SurveyEntry
from app.models.user import RoleCode, User
from app.repositories.survey import entry_repo
from app.schemas.common import Page
from app.schemas.survey_entry import SurveyEntryCreate, SurveyEntryRead, SurveyEntryUpdate
from app.services.audit_service import audit
from app.services.survey_entry_service import can_edit, change_status, create_entry, update_entry
from app.services.survey_entry_summary_service import serialize_entries

router = APIRouter(prefix="/survey-entries", tags=["survey entries"])


def _matches_text(value: str | None, search: str) -> bool:
    return search in (value or "").lower()


@router.post("", response_model=SurveyEntryRead)
async def create(data: SurveyEntryCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    entry = await create_entry(db, user, data)
    payload = await serialize_entries(db, [entry])
    return payload[0]


@router.get("", response_model=Page)
async def list_entries(
    params: ListParams = Depends(),
    product_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: EntryStatus | None = None,
    retailer: str | None = None,
    doctor: str | None = None,
    area: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    stmt = select(SurveyEntry).options(selectinload(SurveyEntry.values)).where(SurveyEntry.company_id == user.company_id, SurveyEntry.is_deleted.is_(False))
    if user.role.code == RoleCode.FIELD_STAFF.value:
        stmt = stmt.where(SurveyEntry.submitted_by == user.id)
    if product_id is not None:
        stmt = stmt.where(SurveyEntry.product_id == product_id)
    if user_id is not None:
        stmt = stmt.where(SurveyEntry.submitted_by == user_id)
    if territory_id is not None:
        stmt = stmt.where(SurveyEntry.territory_id == territory_id)
    if status is not None:
        stmt = stmt.where(SurveyEntry.status == status)
    if date_from is not None:
        stmt = stmt.where(SurveyEntry.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(SurveyEntry.created_at <= datetime.combine(date_to, time.max))

    entries = list((await db.scalars(stmt.order_by(SurveyEntry.updated_at.desc(), SurveyEntry.created_at.desc()))).all())
    payloads = await serialize_entries(db, entries)

    search = (params.search or "").strip().lower()
    retailer_search = (retailer or "").strip().lower()
    doctor_search = (doctor or "").strip().lower()
    area_search = (area or "").strip().lower()

    def include(item: dict) -> bool:
        if retailer_search and not (_matches_text(item.get("retailer_name"), retailer_search) or _matches_text(item.get("retailer_phone"), retailer_search)):
            return False
        if doctor_search and not (_matches_text(item.get("doctor_name"), doctor_search) or _matches_text(item.get("doctor_code"), doctor_search) or _matches_text(item.get("doctor_phone"), doctor_search)):
            return False
        if area_search and not (_matches_text(item.get("area_name"), area_search) or _matches_text(item.get("city"), area_search)):
            return False
        if search:
            haystacks = [
                item.get("display_reference"),
                item.get("product_name"),
                item.get("retailer_name"),
                item.get("retailer_phone"),
                item.get("doctor_name"),
                item.get("doctor_code"),
                item.get("doctor_phone"),
                item.get("submitted_by_name"),
                item.get("submitted_by_email"),
                item.get("area_name"),
            ]
            if not any(_matches_text(value, search) for value in haystacks):
                return False
        return True

    filtered = [item for item in payloads if include(item)]
    start = (params.page - 1) * params.size
    page_items = filtered[start:start + params.size]
    return Page(items=page_items, total=len(filtered), page=params.page, size=params.size)


@router.get("/{entry_id}", response_model=SurveyEntryRead)
async def get(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    entry = await entry_repo.get(db, entry_id, user.company_id)
    if not entry or (user.role.code == RoleCode.FIELD_STAFF.value and entry.submitted_by != user.id):
        raise HTTPException(404, "Entry not found")
    payload = await serialize_entries(db, [entry])
    return payload[0]


@router.patch("/{entry_id}", response_model=SurveyEntryRead)
async def patch(entry_id: uuid.UUID, data: SurveyEntryUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    entry = await update_entry(db, user, entry_id, data)
    payload = await serialize_entries(db, [entry])
    return payload[0]


@router.post("/{entry_id}/submit", response_model=SurveyEntryRead)
async def submit(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    entry = await change_status(db, user, entry_id, EntryStatus.SUBMITTED)
    payload = await serialize_entries(db, [entry])
    return payload[0]


@router.post("/{entry_id}/approve")
async def approve(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    del entry_id, db, user
    raise HTTPException(410, "Survey approval workflow has been removed. Submitted entries are now final unless an admin archives or unlocks them.")


@router.post("/{entry_id}/reject")
async def reject(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    del entry_id, db, user
    raise HTTPException(410, "Survey rejection workflow has been removed. Existing rejected entries were migrated back to draft status.")


@router.delete("/{entry_id}")
async def delete(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    entry = await db.get(SurveyEntry, entry_id)
    if not entry or entry.company_id != user.company_id:
        raise HTTPException(404, "Entry not found")
    if not can_edit(user, entry):
        raise HTTPException(403, "Cannot delete this entry")
    entry.is_deleted = True
    await audit(db, user.company_id, user.id, "survey_entry", entry.id, "delete")
    await db.commit()
    return {"ok": True}
