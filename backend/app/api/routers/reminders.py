import uuid
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, db_session, require_permissions
from app.models.reminder import ReminderStatus
from app.models.user import User
from app.schemas.common import Page
from app.schemas.reminder import ReminderBulkActionRequest, ReminderBulkActionResult, ReminderCreate, ReminderRead, ReminderSummary, ReminderUpdate
from app.services.reminder_admin_service import (
    bulk_cancel,
    bulk_delete,
    duplicate_reminder,
    export_reminders_csv,
    get_visible_reminder_or_404,
    list_audit_timeline,
    list_delivery_logs,
    list_recipients,
    reopen_reminder,
)
from app.services.reminder_service import (
    acknowledge_reminder,
    cancel_reminder,
    complete_reminder,
    create_reminder,
    get_summary,
    list_reminders_for_user,
    serialize_reminders,
    update_reminder,
)

router = APIRouter(prefix='/reminders', tags=['reminders'])


@router.get('', response_model=Page)
async def list_reminders(
    params: ListParams = Depends(),
    status: ReminderStatus | None = None,
    category: str | None = None,
    priority: str | None = None,
    assigned_to_me: bool | None = None,
    created_by_me: bool | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    overdue: bool | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions('reminders.view')),
) -> Page:
    filters: dict[str, object] = {
        'status': status.value if status else None,
        'category': category,
        'priority': priority,
        'assigned_to_me': assigned_to_me,
        'created_by_me': created_by_me,
        'overdue': overdue,
    }
    items, total = await list_reminders_for_user(db, user=user, search=params.search, page=params.page, size=params.size, filters=filters)
    if due_from or due_to:
        start = datetime.combine(due_from, time.min) if due_from else None
        end = datetime.combine(due_to, time.max) if due_to else None
        items = [item for item in items if (start is None or item.due_at >= start) and (end is None or item.due_at <= end)]
        total = len(items)
        items = items[: params.size]
    return Page(items=items, total=total, page=params.page, size=params.size)


@router.get('/summary', response_model=ReminderSummary)
async def summary(db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.view'))):
    return await get_summary(db, user=user)


@router.get('/export.csv')
async def export_csv(
    params: ListParams = Depends(),
    status: ReminderStatus | None = None,
    category: str | None = None,
    priority: str | None = None,
    assigned_to_me: bool | None = None,
    created_by_me: bool | None = None,
    overdue: bool | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions('reminders.export')),
):
    filters: dict[str, object] = {
        'status': status.value if status else None,
        'category': category,
        'priority': priority,
        'assigned_to_me': assigned_to_me,
        'created_by_me': created_by_me,
        'overdue': overdue,
    }
    content = await export_reminders_csv(db, user=user, search=params.search, filters=filters)
    return Response(content, media_type='text/csv; charset=utf-8', headers={'Content-Disposition': 'attachment; filename=reminders.csv'})


@router.post('', response_model=ReminderRead)
async def create(data: ReminderCreate, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.create'))):
    reminder = await create_reminder(db, user, data)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.post('/bulk-cancel', response_model=ReminderBulkActionResult)
async def bulk_cancel_route(data: ReminderBulkActionRequest, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.edit'))):
    return await bulk_cancel(db, user=user, reminder_ids=data.ids)


@router.post('/bulk-delete', response_model=ReminderBulkActionResult)
async def bulk_delete_route(data: ReminderBulkActionRequest, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.delete'))):
    return await bulk_delete(db, user=user, reminder_ids=data.ids)


@router.get('/{reminder_id}', response_model=ReminderRead)
async def get(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.view'))):
    reminder = await get_visible_reminder_or_404(db, reminder_id=reminder_id, user=user)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.get('/{reminder_id}/recipients', response_model=Page)
async def recipients(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.view'))):
    items = await list_recipients(db, reminder_id=reminder_id, user=user)
    return Page(items=items, total=len(items), page=1, size=max(len(items), 1))


@router.get('/{reminder_id}/delivery-logs', response_model=Page)
async def delivery_logs(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.view'))):
    items = await list_delivery_logs(db, reminder_id=reminder_id, user=user)
    return Page(items=items, total=len(items), page=1, size=max(len(items), 1))


@router.get('/{reminder_id}/audit', response_model=Page)
async def audit_timeline(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.view'))):
    items = await list_audit_timeline(db, reminder_id=reminder_id, user=user)
    return Page(items=items, total=len(items), page=1, size=max(len(items), 1))


@router.patch('/{reminder_id}', response_model=ReminderRead)
async def patch(reminder_id: uuid.UUID, data: ReminderUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.edit'))):
    reminder = await update_reminder(db, user, reminder_id, data)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.delete('/{reminder_id}')
async def delete(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.delete'))):
    from app.services.reminder_service import delete_reminder
    await delete_reminder(db, user, reminder_id)
    return {'ok': True}


@router.post('/{reminder_id}/cancel', response_model=ReminderRead)
async def cancel(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.edit'))):
    reminder = await cancel_reminder(db, user, reminder_id)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.post('/{reminder_id}/acknowledge', response_model=ReminderRead)
async def acknowledge(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.acknowledge'))):
    reminder = await acknowledge_reminder(db, user, reminder_id)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.post('/{reminder_id}/complete', response_model=ReminderRead)
async def complete(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.complete'))):
    reminder = await complete_reminder(db, user, reminder_id)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.post('/{reminder_id}/reopen', response_model=ReminderRead)
async def reopen(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.edit'))):
    reminder = await reopen_reminder(db, user=user, reminder_id=reminder_id)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]


@router.post('/{reminder_id}/duplicate', response_model=ReminderRead)
async def duplicate(reminder_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions('reminders.edit'))):
    reminder = await duplicate_reminder(db, user=user, reminder_id=reminder_id)
    return (await serialize_reminders(db, [reminder], viewer_user_id=user.id))[0]
