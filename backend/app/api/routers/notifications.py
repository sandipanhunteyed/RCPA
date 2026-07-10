import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.repositories.notifications import notification_repo
from app.schemas.common import Page
from app.schemas.notification import DeviceTokenCreate, DeviceTokenRead, NotificationPreferenceRead, NotificationPreferenceUpdate, NotificationRead, NotificationUnreadCount
from app.services.notification_service import notification_service
from app.models.user import User

router = APIRouter(tags=["notifications"])


@router.get("/notifications", response_model=Page)
async def list_notifications(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    is_read: bool | None = None,
    type: str | None = None,
    severity: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    rows, total = await notification_repo.list_notifications(db, company_id=user.company_id, user_id=user.id, search=None, page=page, size=size, is_read=is_read, type=type, severity=severity)
    return Page(items=[NotificationRead.model_validate(row).model_dump(mode="json") for row in rows], total=total, page=page, size=size)


@router.get("/notifications/unread-count", response_model=NotificationUnreadCount)
async def unread_count(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> NotificationUnreadCount:
    return NotificationUnreadCount(count=await notification_service.get_unread_count(db, company_id=user.company_id, user_id=user.id))


@router.post("/notifications/{notification_id}/read", response_model=NotificationRead)
async def mark_read(notification_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> NotificationRead:
    row = await notification_service.mark_read(db, company_id=user.company_id, user_id=user.id, notification_id=notification_id)
    if not row:
        raise HTTPException(404, "Notification not found")
    return NotificationRead.model_validate(row)


@router.post("/notifications/read-all")
async def mark_all_read(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, int]:
    return {"updated": await notification_service.mark_all_read(db, company_id=user.company_id, user_id=user.id)}


@router.delete("/notifications/{notification_id}")
async def delete_notification(notification_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    row = await notification_repo.get_notification(db, company_id=user.company_id, user_id=user.id, notification_id=notification_id)
    if not row:
        raise HTTPException(404, "Notification not found")
    await db.delete(row)
    await db.commit()
    return {"ok": True}


@router.get("/notification-preferences", response_model=NotificationPreferenceRead)
async def get_preferences(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> NotificationPreferenceRead:
    pref = await notification_service.get_preferences(db, company_id=user.company_id, user_id=user.id)
    return NotificationPreferenceRead.model_validate(pref)


@router.put("/notification-preferences", response_model=NotificationPreferenceRead)
async def update_preferences(data: NotificationPreferenceUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> NotificationPreferenceRead:
    pref = await notification_service.update_preferences(db, company_id=user.company_id, user_id=user.id, data=data)
    return NotificationPreferenceRead.model_validate(pref)


@router.post("/mobile/device-tokens", response_model=DeviceTokenRead)
async def register_device_token(data: DeviceTokenCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> DeviceTokenRead:
    token = await notification_service.upsert_device_token(db, company_id=user.company_id, user_id=user.id, token=data.token, platform=data.platform, device_name=data.device_name)
    return DeviceTokenRead.model_validate(token)


@router.delete("/mobile/device-tokens/{token_id}")
async def delete_device_token(token_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    ok = await notification_service.delete_device_token(db, company_id=user.company_id, user_id=user.id, token_id=token_id)
    if not ok:
        raise HTTPException(404, "Device token not found")
    return {"ok": True}
