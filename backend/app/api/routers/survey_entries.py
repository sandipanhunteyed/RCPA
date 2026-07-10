import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, current_user, db_session
from app.models.survey import EntryStatus, SurveyEntry
from app.models.user import RoleCode, User
from app.repositories.survey import entry_repo
from app.schemas.common import Page
from app.schemas.survey_entry import SurveyEntryCreate, SurveyEntryRead, SurveyEntryUpdate
from app.services.audit_service import audit
from app.services.survey_entry_service import can_edit, change_status, create_entry, update_entry

router = APIRouter(prefix="/survey-entries", tags=["survey entries"])


@router.post("", response_model=SurveyEntryRead)
async def create(data: SurveyEntryCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await create_entry(db, user, data)


@router.get("", response_model=Page)
async def list_entries(
    params: ListParams = Depends(),
    product_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: EntryStatus | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    filters = {"product_id": product_id, "submitted_by": user_id, "territory_id": territory_id, "status": status}
    if user.role.code == RoleCode.FIELD_STAFF.value:
        filters["submitted_by"] = user.id
    items, total = await entry_repo.list(db, user.company_id, params.search, params.page, params.size, "-updated_at", filters)
    return Page(items=[SurveyEntryRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.get("/{entry_id}", response_model=SurveyEntryRead)
async def get(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    entry = await entry_repo.get(db, entry_id, user.company_id)
    if not entry or (user.role.code == RoleCode.FIELD_STAFF.value and entry.submitted_by != user.id):
        raise HTTPException(404, "Entry not found")
    return entry


@router.patch("/{entry_id}", response_model=SurveyEntryRead)
async def patch(entry_id: uuid.UUID, data: SurveyEntryUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await update_entry(db, user, entry_id, data)


@router.post("/{entry_id}/submit", response_model=SurveyEntryRead)
async def submit(entry_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await change_status(db, user, entry_id, EntryStatus.SUBMITTED)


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
