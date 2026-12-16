import base64
import mimetypes
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role, current_user, db_session
from app.core.security import utcnow
from app.models.campaign import (
    Campaign,
    CampaignAudienceType,
    CampaignEvent,
    CampaignEventType,
    CampaignOwnerType,
    CampaignPlacement,
    CampaignStatus,
)
from app.models.user import RoleCode, User
from app.schemas.campaign import (
    CampaignCreate,
    CampaignEventResponse,
    CampaignRead,
    CampaignUpdate,
    CampaignUploadResponse,
)
from app.schemas.common import Page

router = APIRouter(prefix="/campaigns", tags=["campaigns"])

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads" / "campaigns"
ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024

WEB_PLACEMENTS = {CampaignPlacement.WEB_POPUP.value, CampaignPlacement.ADMIN_PORTAL_BANNER.value}
MOBILE_PLACEMENTS = {
    CampaignPlacement.MOBILE_HOME_CAROUSEL.value,
    CampaignPlacement.MOBILE_AFTER_LOGIN.value,
    CampaignPlacement.MOBILE_ALERT_INTERSTITIAL.value,
    CampaignPlacement.MOBILE_POPUP.value,
}


def _ensure_admin(user: User) -> None:
    assert_role(user, RoleCode.ADMIN)


def _is_super_admin(user: User) -> bool:
    return Boolean_is_super(user)


def Boolean_is_super(user: User) -> bool:
    return bool(user.role and user.role.code == RoleCode.SUPER_ADMIN.value)


def _tenant_access_filter(user: User):
    if _is_super_admin(user):
        return True
    return and_tenant_filter(user)


def and_tenant_filter(user: User):
    return (Campaign.owner_type == CampaignOwnerType.TENANT.value) & (Campaign.owner_tenant_id == user.company_id)


async def _get_managed_campaign(db: AsyncSession, user: User, campaign_id: uuid.UUID) -> Campaign:
    _ensure_admin(user)
    campaign = await db.scalar(select(Campaign).where(Campaign.id == campaign_id))
    if not campaign:
        raise HTTPException(404, "Campaign not found")
    if not _is_super_admin(user):
        if campaign.owner_type != CampaignOwnerType.TENANT.value or campaign.owner_tenant_id != user.company_id:
            raise HTTPException(403, "Insufficient permissions for this campaign")
    return campaign


async def _save_uploaded_image(file: UploadFile) -> str:
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(422, f"Unsupported image format. Allowed: {', '.join(sorted(ALLOWED_IMAGE_EXTS))}")
    content = await file.read()
    if not content:
        raise HTTPException(422, "Empty file")
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(422, "Image exceeds 5 MB limit")
    mime = file.content_type or mimetypes.guess_type(file.filename or "")[0] or "image/png"
    b64 = base64.b64encode(content).decode("ascii")
    return f"data:{mime};base64,{b64}"


def _matches_audience(campaign: Campaign, user: User) -> bool:
    details = campaign.audience_details or {}
    atype = campaign.audience_type
    if atype == CampaignAudienceType.ALL_TENANTS.value:
        return campaign.owner_type == CampaignOwnerType.PLATFORM.value
    if atype == CampaignAudienceType.SELECTED_TENANTS.value:
        if campaign.owner_type != CampaignOwnerType.PLATFORM.value:
            return False
        tenant_ids = {str(x) for x in details.get("tenant_ids", [])}
        return str(user.company_id) in tenant_ids
    if atype == CampaignAudienceType.ALL_MY_TENANT_USERS.value:
        return campaign.owner_tenant_id == user.company_id
    if atype == CampaignAudienceType.SELECTED_USERS.value:
        if campaign.owner_type == CampaignOwnerType.TENANT.value and campaign.owner_tenant_id != user.company_id:
            return False
        user_ids = {str(x) for x in details.get("user_ids", [])}
        return str(user.id) in user_ids
    if atype == CampaignAudienceType.ROLE.value:
        if campaign.owner_type == CampaignOwnerType.TENANT.value and campaign.owner_tenant_id != user.company_id:
            return False
        roles = {str(x).lower() for x in details.get("roles", [])}
        user_role = (user.role.code if user.role else "").lower()
        return user_role in roles
    return False


async def _deliver_campaigns(db: AsyncSession, user: User, placements: set[str] | None = None) -> list[Campaign]:
    now = utcnow()
    stmt = select(Campaign).where(
        Campaign.status == CampaignStatus.ACTIVE.value,
        Campaign.start_at <= now,
        Campaign.end_at >= now,
        or_(
            Campaign.owner_type == CampaignOwnerType.PLATFORM.value,
            Campaign.owner_tenant_id == user.company_id,
        ),
    )
    if placements:
        stmt = stmt.where(Campaign.placement.in_(placements))
    stmt = stmt.order_by(Campaign.priority.desc(), Campaign.created_at.desc())
    candidates = list((await db.scalars(stmt)).all())
    return [c for c in candidates if _matches_audience(c, user)]


async def _record_event(
    db: AsyncSession,
    user: User,
    request: Request,
    campaign_id: uuid.UUID,
    event_type: CampaignEventType,
) -> CampaignEventResponse:
    campaign = await db.scalar(select(Campaign).where(Campaign.id == campaign_id))
    if not campaign:
        raise HTTPException(404, "Campaign not found")
    if campaign.owner_type == CampaignOwnerType.TENANT.value and campaign.owner_tenant_id != user.company_id and not _is_super_admin(user):
        raise HTTPException(403, "Forbidden")

    session_id = getattr(request.state, "session_id", None)
    db.add(
        CampaignEvent(
            campaign_id=campaign_id,
            user_id=user.id,
            session_id=session_id,
            event_type=event_type.value,
        )
    )
    counter_col = {
        CampaignEventType.IMPRESSION: {"impressions_count": Campaign.impressions_count + 1},
        CampaignEventType.CLICK: {"clicks_count": Campaign.clicks_count + 1},
        CampaignEventType.DISMISS: {"dismissals_count": Campaign.dismissals_count + 1},
    }[event_type]
    await db.execute(update(Campaign).where(Campaign.id == campaign_id).values(**counter_col))
    await db.commit()
    return CampaignEventResponse(campaign_id=campaign_id, event_type=event_type.value)


@router.post("/upload", response_model=CampaignUploadResponse)
async def upload_campaign_image(
    file: UploadFile = File(...),
    user: User = Depends(current_user),
) -> CampaignUploadResponse:
    _ensure_admin(user)
    url = await _save_uploaded_image(file)
    return CampaignUploadResponse(image_url=url)


@router.get("/assets/{filename}")
async def serve_campaign_asset(filename: str) -> FileResponse:
    safe = Path(filename).name
    target = UPLOAD_DIR / safe
    if not target.is_file():
        raise HTTPException(404, "Asset not found")
    return FileResponse(target)


@router.get("/delivery", response_model=list[CampaignRead])
async def deliver_campaigns(
    placement: str | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[Campaign]:
    placements = {placement} if placement else None
    return await _deliver_campaigns(db, user, placements=placements)


@router.get("/delivery/web", response_model=list[CampaignRead])
async def deliver_web_campaigns(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[Campaign]:
    return await _deliver_campaigns(db, user, placements=WEB_PLACEMENTS)


@router.get("/delivery/mobile", response_model=list[CampaignRead])
async def deliver_mobile_campaigns(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[Campaign]:
    return await _deliver_campaigns(db, user, placements=MOBILE_PLACEMENTS)


@router.get("", response_model=Page)
async def list_campaigns(
    status: str | None = Query(default=None),
    placement: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    _ensure_admin(user)
    conditions = []
    if not _is_super_admin(user):
        conditions.append(Campaign.owner_type == CampaignOwnerType.TENANT.value)
        conditions.append(Campaign.owner_tenant_id == user.company_id)
    if status:
        conditions.append(Campaign.status == status)
    if placement:
        conditions.append(Campaign.placement == placement)

    total = int((await db.scalar(select(func.count()).select_from(Campaign).where(*conditions))) or 0)
    stmt = (
        select(Campaign)
        .where(*conditions)
        .order_by(Campaign.priority.desc(), Campaign.created_at.desc())
        .offset((page - 1) * size)
        .limit(size)
    )
    items = list((await db.scalars(stmt)).all())
    return Page(
        items=[CampaignRead.model_validate(item).model_dump(mode="json") for item in items],
        total=total,
        page=page,
        size=size,
    )


@router.post("", response_model=CampaignRead)
async def create_campaign(
    data: CampaignCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    _ensure_admin(user)
    owner_type = data.owner_type
    owner_tenant_id = data.owner_tenant_id
    if not _is_super_admin(user):
        owner_type = CampaignOwnerType.TENANT.value
        owner_tenant_id = user.company_id
    elif owner_type == CampaignOwnerType.TENANT.value and owner_tenant_id is None:
        owner_tenant_id = user.company_id
    elif owner_type == CampaignOwnerType.PLATFORM.value:
        owner_tenant_id = None

    campaign = Campaign(
        owner_type=owner_type,
        owner_tenant_id=owner_tenant_id,
        created_by=user.id,
        updated_by=user.id,
        title=data.title.strip(),
        body=data.body,
        placement=data.placement,
        image_url=data.image_url,
        image_url_carousel=data.image_url_carousel,
        image_url_mobile_popup=data.image_url_mobile_popup,
        image_url_web_popup=data.image_url_web_popup,
        focal_x=data.focal_x,
        focal_y=data.focal_y,
        action_type=data.action_type,
        action_destination=data.action_destination,
        audience_type=data.audience_type,
        audience_details=data.audience_details,
        start_at=data.start_at,
        end_at=data.end_at,
        timezone=data.timezone,
        status=data.status,
        priority=data.priority,
        frequency_cap=data.frequency_cap,
    )
    db.add(campaign)
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.get("/{campaign_id}", response_model=CampaignRead)
async def get_campaign(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    return await _get_managed_campaign(db, user, campaign_id)


@router.patch("/{campaign_id}", response_model=CampaignRead)
async def update_campaign(
    campaign_id: uuid.UUID,
    data: CampaignUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    campaign = await _get_managed_campaign(db, user, campaign_id)
    updates = data.model_dump(exclude_unset=True)
    new_start = updates.get("start_at", campaign.start_at)
    new_end = updates.get("end_at", campaign.end_at)
    if new_end <= new_start:
        raise HTTPException(422, "end_at must be after start_at")
    for k, v in updates.items():
        setattr(campaign, k, v.strip() if k == "title" and isinstance(v, str) else v)
    campaign.updated_by = user.id
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.delete("/{campaign_id}")
async def delete_campaign(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    campaign = await _get_managed_campaign(db, user, campaign_id)
    await db.delete(campaign)
    await db.commit()
    return {"ok": True}


@router.post("/{campaign_id}/publish", response_model=CampaignRead)
async def publish_campaign(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    campaign = await _get_managed_campaign(db, user, campaign_id)
    campaign.status = CampaignStatus.ACTIVE.value
    campaign.updated_by = user.id
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.post("/{campaign_id}/pause", response_model=CampaignRead)
async def pause_campaign(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    campaign = await _get_managed_campaign(db, user, campaign_id)
    campaign.status = CampaignStatus.PAUSED.value
    campaign.updated_by = user.id
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.post("/{campaign_id}/archive", response_model=CampaignRead)
async def archive_campaign(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    campaign = await _get_managed_campaign(db, user, campaign_id)
    campaign.status = CampaignStatus.ARCHIVED.value
    campaign.updated_by = user.id
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.post("/{campaign_id}/image", response_model=CampaignRead)
async def upload_campaign_specific_image(
    campaign_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Campaign:
    campaign = await _get_managed_campaign(db, user, campaign_id)
    campaign.image_url = await _save_uploaded_image(file)
    campaign.updated_by = user.id
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.post("/{campaign_id}/impression", response_model=CampaignEventResponse)
async def track_impression(
    campaign_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> CampaignEventResponse:
    return await _record_event(db, user, request, campaign_id, CampaignEventType.IMPRESSION)


@router.post("/{campaign_id}/click", response_model=CampaignEventResponse)
async def track_click(
    campaign_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> CampaignEventResponse:
    return await _record_event(db, user, request, campaign_id, CampaignEventType.CLICK)


@router.post("/{campaign_id}/dismiss", response_model=CampaignEventResponse)
async def track_dismiss(
    campaign_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> CampaignEventResponse:
    return await _record_event(db, user, request, campaign_id, CampaignEventType.DISMISS)
