import base64
import csv
import io
import mimetypes
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Body, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role, current_user, db_session
from app.core.security import utcnow
from app.schemas.notification import NotificationCreate
from app.services.notification_service import notification_service
from app.models.campaign import (
    Campaign,
    CampaignAudienceType,
    CampaignDoctorQr,
    CampaignEvent,
    CampaignEventType,
    CampaignOwnerType,
    CampaignPatientLead,
    CampaignPlacement,
    CampaignStatus,
    UserDoctorAssignment,
)
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.master import Doctor, Product, Territory
from app.models.user import Company, RoleCode, User
from app.models.workforce import EmployeeTerritoryAssignment
from app.schemas.campaign import (
    CampaignCreate,
    CampaignEventResponse,
    CampaignRead,
    CampaignUpdate,
    CampaignUploadResponse,
    DoctorQrCreate,
    DoctorQrFormConfigUpdate,
    DoctorQrRead,
    PatientLeadRead,
    PatientLeadSubmit,
    PublicQrInfo,
    UserDoctorAssignmentRead,
    UserDoctorAssignmentUpdate,
)
from app.schemas.common import Page

router = APIRouter(prefix="/campaigns", tags=["campaigns"])
public_scan_router = APIRouter(prefix="/public/scan", tags=["public-campaign-scan"])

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
        items=[CampaignRead.model_validate(item).model_dump(mode="json", exclude_none=True) for item in items],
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

    merged_product_ids = list(dict.fromkeys([*(data.product_ids or []), *([data.product_id] if data.product_id else [])]))
    audience_details = dict(data.audience_details or {})
    if merged_product_ids:
        audience_details["product_ids"] = [str(pid) for pid in merged_product_ids]

    campaign = Campaign(
        owner_type=owner_type,
        owner_tenant_id=owner_tenant_id,
        created_by=user.id,
        updated_by=user.id,
        title=data.title.strip(),
        body=data.body,
        product_id=merged_product_ids[0] if merged_product_ids else None,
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
        audience_details=audience_details,
        start_at=data.start_at,
        end_at=data.end_at,
        timezone=data.timezone,
        status=data.status,
        priority=data.priority,
        frequency_cap=data.frequency_cap,
        qr_token=f"QR-{uuid.uuid4().hex[:8].upper()}",
    )
    db.add(campaign)
    await db.commit()
    await db.refresh(campaign)
    return campaign


@router.get("/available", response_model=list[CampaignRead])
async def list_available_campaigns_for_qr(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[Campaign]:
    stmt = (
        select(Campaign)
        .where(
            Campaign.owner_type == CampaignOwnerType.TENANT.value,
            Campaign.owner_tenant_id == user.company_id,
            Campaign.status != CampaignStatus.ARCHIVED.value,
        )
        .order_by(Campaign.priority.desc(), Campaign.created_at.desc())
        .limit(100)
    )
    return list((await db.scalars(stmt)).all())


@router.get("/qrs", response_model=list[DoctorQrRead])
async def list_campaign_qrs(
    campaign_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[DoctorQrRead]:
    return await list_doctor_qrs(campaign_id=campaign_id, db=db, user=user)


@router.get("/doctor-qrs", response_model=list[DoctorQrRead])
async def list_doctor_qrs(
    campaign_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[DoctorQrRead]:
    stmt = (
        select(
            CampaignDoctorQr,
            Campaign.title.label("campaign_title"),
            Product.name.label("product_name"),
            Doctor.name.label("doctor_name"),
            User.name.label("mr_name"),
        )
        .join(Campaign, Campaign.id == CampaignDoctorQr.campaign_id)
        .outerjoin(Doctor, Doctor.id == CampaignDoctorQr.doctor_id)
        .outerjoin(User, User.id == CampaignDoctorQr.mr_user_id)
        .outerjoin(Product, Product.id == CampaignDoctorQr.product_id)
        .where(CampaignDoctorQr.company_id == user.company_id)
    )
    if campaign_id:
        stmt = stmt.where(CampaignDoctorQr.campaign_id == campaign_id)
    stmt = stmt.order_by(CampaignDoctorQr.created_at.desc())
    rows = (await db.execute(stmt)).all()
    if not rows:
        return []
    qr_ids = [r[0].id for r in rows]
    lead_counts_rows = (
        await db.execute(
            select(CampaignPatientLead.qr_id, func.count(CampaignPatientLead.id))
            .where(CampaignPatientLead.qr_id.in_(qr_ids))
            .group_by(CampaignPatientLead.qr_id)
        )
    ).all()
    lead_counts = {r[0]: int(r[1]) for r in lead_counts_rows}
    return [
        DoctorQrRead(
            id=qr.id,
            company_id=qr.company_id,
            campaign_id=qr.campaign_id,
            campaign_title=c_title,
            product_id=qr.product_id,
            product_name=p_name,
            doctor_id=qr.doctor_id,
            doctor_name=d_name,
            mr_user_id=qr.mr_user_id,
            mr_name=u_name,
            qr_token=qr.qr_token,
            scan_count=qr.scan_count,
            leads_count=lead_counts.get(qr.id, 0),
            is_active=qr.is_active,
            form_config=qr.form_config or {},
            created_at=qr.created_at,
        )
        for qr, c_title, p_name, d_name, u_name in rows
    ]


@router.patch("/doctor-qrs/{qr_id}/form-config", response_model=DoctorQrRead)
@router.patch("/qrs/{qr_id}/form-config", response_model=DoctorQrRead)
async def update_campaign_qr_form_config(
    qr_id: uuid.UUID,
    data: DoctorQrFormConfigUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorQrRead:
    qr = await db.scalar(select(CampaignDoctorQr).where(CampaignDoctorQr.id == qr_id))
    if not qr:
        raise HTTPException(404, "QR code not found")
    if qr.company_id != user.company_id and not _is_super_admin(user):
        raise HTTPException(403, "Forbidden")
    qr.form_config = data.form_config or {}
    await db.commit()
    await db.refresh(qr)
    campaign = await db.scalar(select(Campaign).where(Campaign.id == qr.campaign_id))
    product = await db.scalar(select(Product).where(Product.id == qr.product_id)) if qr.product_id else None
    doc = await db.scalar(select(Doctor).where(Doctor.id == qr.doctor_id)) if qr.doctor_id else None
    mr = await db.scalar(select(User).where(User.id == qr.mr_user_id)) if qr.mr_user_id else None
    leads_count = int((await db.scalar(select(func.count(CampaignPatientLead.id)).where(CampaignPatientLead.qr_id == qr.id))) or 0)
    return DoctorQrRead(
        id=qr.id,
        company_id=qr.company_id,
        campaign_id=qr.campaign_id,
        campaign_title=campaign.title if campaign else "",
        product_id=qr.product_id,
        product_name=product.name if product else None,
        doctor_id=qr.doctor_id,
        doctor_name=doc.name if doc else None,
        mr_user_id=qr.mr_user_id,
        mr_name=mr.name if mr else None,
        qr_token=qr.qr_token,
        scan_count=qr.scan_count,
        leads_count=leads_count,
        is_active=qr.is_active,
        form_config=qr.form_config or {},
        created_at=qr.created_at,
    )


@router.delete("/doctor-qrs/{qr_id}")
@router.delete("/qrs/{qr_id}")
async def delete_campaign_qr(
    qr_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    qr = await db.scalar(select(CampaignDoctorQr).where(CampaignDoctorQr.id == qr_id))
    if not qr:
        raise HTTPException(404, "QR code not found")
    if qr.company_id != user.company_id and not _is_super_admin(user):
        raise HTTPException(403, "Forbidden")
    role_code = (user.role.code if user.role else "").lower()
    if role_code == RoleCode.FIELD_STAFF.value and qr.mr_user_id != user.id:
        raise HTTPException(403, "Forbidden")
    await db.delete(qr)
    await db.commit()
    return {"ok": True}


@router.delete("/patient-leads/{lead_id}")
async def delete_patient_lead(
    lead_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    _ensure_admin(user)
    lead = await db.scalar(select(CampaignPatientLead).where(CampaignPatientLead.id == lead_id))
    if not lead:
        raise HTTPException(404, "Patient lead not found")
    if lead.company_id != user.company_id and not _is_super_admin(user):
        raise HTTPException(403, "Forbidden")
    await db.delete(lead)
    await db.commit()
    return {"ok": True}


def _normalize_doc_name(name: str | None) -> str:
    if not name:
        return ""
    text = re.sub(r"\s+", " ", name.strip().lower())
    text = re.sub(r"^dr\.?\s+", "", text)
    return text.strip()


async def _get_subordinate_user_ids(db: AsyncSession, root_user: User) -> set[uuid.UUID]:
    rows = (
        await db.execute(
            select(User.id, User.manager_id).where(User.company_id == root_user.company_id)
        )
    ).all()
    children_map: dict[uuid.UUID, list[uuid.UUID]] = {}
    for uid, mid in rows:
        if mid:
            children_map.setdefault(mid, []).append(uid)
    visited: set[uuid.UUID] = {root_user.id}
    stack = [root_user.id]
    while stack:
        current = stack.pop()
        for child_id in children_map.get(current, []):
            if child_id not in visited:
                visited.add(child_id)
                stack.append(child_id)
    return visited


async def _get_scoped_assigned_doctors(db: AsyncSession, user: User) -> tuple[set[uuid.UUID], set[str]]:
    scoped_user_ids = await _get_subordinate_user_ids(db, user)

    # 1) Gather Territory, Region, Zone from User + subordinates + EmployeeTerritoryAssignment
    user_geo_rows = (
        await db.execute(
            select(User.territory_id, User.region_id, User.zone_id).where(
                User.company_id == user.company_id,
                User.id.in_(scoped_user_ids),
            )
        )
    ).all()
    territory_ids: set[uuid.UUID] = set()
    region_ids: set[uuid.UUID] = set()
    zone_ids: set[uuid.UUID] = set()
    for tid, rid, zid in user_geo_rows:
        if tid:
            territory_ids.add(tid)
        if rid:
            region_ids.add(rid)
        if zid:
            zone_ids.add(zid)

    extra_tids = (
        await db.scalars(
            select(EmployeeTerritoryAssignment.territory_id).where(
                EmployeeTerritoryAssignment.company_id == user.company_id,
                EmployeeTerritoryAssignment.user_id.in_(scoped_user_ids),
                EmployeeTerritoryAssignment.is_active.is_(True),
                EmployeeTerritoryAssignment.territory_id.is_not(None),
            )
        )
    ).all()
    territory_ids.update(t for t in extra_tids if t)

    # 2) Expand Zone & Region -> Territory IDs
    if region_ids or zone_ids:
        t_conds = []
        if region_ids:
            t_conds.append(Territory.region_id.in_(region_ids))
        if zone_ids:
            t_conds.append(Territory.zone_id.in_(zone_ids))
        geo_tids = (
            await db.scalars(
                select(Territory.id).where(
                    Territory.company_id == user.company_id,
                    Territory.is_deleted.is_(False),
                    or_(*t_conds),
                )
            )
        ).all()
        territory_ids.update(geo_tids)

    # 3) Gather Doctors in those Territories + Practice Locations + explicit UserDoctorAssignment
    doc_ids: set[uuid.UUID] = set()
    if territory_ids:
        terr_doc_ids = (
            await db.scalars(
                select(Doctor.id).where(
                    Doctor.company_id == user.company_id,
                    Doctor.is_deleted.is_(False),
                    Doctor.territory_id.in_(territory_ids),
                )
            )
        ).all()
        doc_ids.update(terr_doc_ids)

        loc_doc_ids = (
            await db.scalars(
                select(DoctorPracticeLocation.doctor_id).where(
                    DoctorPracticeLocation.company_id == user.company_id,
                    DoctorPracticeLocation.territory_id.in_(territory_ids),
                )
            )
        ).all()
        doc_ids.update(loc_doc_ids)

    explicit_doc_ids = (
        await db.scalars(
            select(UserDoctorAssignment.doctor_id).where(
                UserDoctorAssignment.company_id == user.company_id,
                UserDoctorAssignment.user_id.in_(scoped_user_ids),
                UserDoctorAssignment.is_active.is_(True),
            )
        )
    ).all()
    doc_ids.update(explicit_doc_ids)

    if not doc_ids:
        return set(), set()
    doc_names_raw = (
        await db.scalars(
            select(Doctor.name).where(
                Doctor.company_id == user.company_id,
                Doctor.id.in_(doc_ids),
            )
        )
    ).all()
    norm_names = {_normalize_doc_name(n) for n in doc_names_raw if _normalize_doc_name(n)}
    return doc_ids, norm_names


@router.get("/doctor-assignments", response_model=list[UserDoctorAssignmentRead])
async def list_doctor_assignments(
    user_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[UserDoctorAssignmentRead]:
    role_code = (user.role.code if user.role else "").lower()
    is_admin = role_code in {RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value}

    users_stmt = select(User).where(User.company_id == user.company_id, User.is_active.is_(True))
    if not is_admin:
        scoped_ids = await _get_subordinate_user_ids(db, user)
        users_stmt = users_stmt.where(User.id.in_(scoped_ids))
    if user_id:
        users_stmt = users_stmt.where(User.id == user_id)
    users_list = list((await db.scalars(users_stmt.order_by(User.name.asc()))).all())
    if not users_list:
        return []

    target_ids = [u.id for u in users_list]
    rows = (
        await db.execute(
            select(UserDoctorAssignment.user_id, Doctor.id, Doctor.name)
            .join(Doctor, Doctor.id == UserDoctorAssignment.doctor_id)
            .where(
                UserDoctorAssignment.company_id == user.company_id,
                UserDoctorAssignment.user_id.in_(target_ids),
                UserDoctorAssignment.is_active.is_(True),
            )
            .order_by(Doctor.name.asc())
        )
    ).all()
    by_user: dict[uuid.UUID, list[tuple[uuid.UUID, str]]] = {}
    for uid, did, dname in rows:
        by_user.setdefault(uid, []).append((did, dname))

    return [
        UserDoctorAssignmentRead(
            user_id=u.id,
            user_name=u.name,
            role_code=u.role.code if u.role else None,
            doctor_ids=[d[0] for d in by_user.get(u.id, [])],
            doctor_names=[d[1] for d in by_user.get(u.id, [])],
        )
        for u in users_list
    ]


@router.put("/doctor-assignments/{target_user_id}", response_model=UserDoctorAssignmentRead)
async def set_user_doctor_assignments(
    target_user_id: uuid.UUID,
    data: UserDoctorAssignmentUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> UserDoctorAssignmentRead:
    role_code = (user.role.code if user.role else "").lower()
    if role_code not in {RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value, RoleCode.MANAGER.value}:
        raise HTTPException(403, "Only Admins or Managers can assign doctors")

    target = await db.scalar(select(User).where(User.id == target_user_id, User.company_id == user.company_id))
    if not target:
        raise HTTPException(404, "User not found")
    if role_code == RoleCode.MANAGER.value:
        sub_ids = await _get_subordinate_user_ids(db, user)
        if target.id not in sub_ids:
            raise HTTPException(403, "You can only assign doctors to yourself or your team")

    unique_doc_ids = list(dict.fromkeys(data.doctor_ids))
    valid_docs: list[Doctor] = []
    if unique_doc_ids:
        valid_docs = list(
            (
                await db.scalars(
                    select(Doctor).where(Doctor.company_id == user.company_id, Doctor.id.in_(unique_doc_ids))
                )
            ).all()
        )

    await db.execute(
        delete(UserDoctorAssignment).where(
            UserDoctorAssignment.company_id == user.company_id,
            UserDoctorAssignment.user_id == target.id,
        )
    )
    for d in valid_docs:
        db.add(
            UserDoctorAssignment(
                company_id=user.company_id,
                user_id=target.id,
                doctor_id=d.id,
                is_active=True,
            )
        )
    await db.commit()
    return UserDoctorAssignmentRead(
        user_id=target.id,
        user_name=target.name,
        role_code=target.role.code if target.role else None,
        doctor_ids=[d.id for d in valid_docs],
        doctor_names=[d.name for d in valid_docs],
    )


@router.get("/patient-leads", response_model=list[PatientLeadRead])
async def list_patient_leads(
    campaign_id: uuid.UUID | None = Query(default=None),
    product_id: uuid.UUID | None = Query(default=None),
    doctor_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[PatientLeadRead]:
    stmt = (
        select(
            CampaignPatientLead,
            Campaign.title.label("campaign_title"),
            Product.name.label("product_name"),
            Doctor.name.label("doctor_name"),
            User.name.label("mr_name"),
        )
        .join(Campaign, Campaign.id == CampaignPatientLead.campaign_id)
        .outerjoin(Doctor, Doctor.id == CampaignPatientLead.doctor_id)
        .outerjoin(User, User.id == CampaignPatientLead.mr_user_id)
        .outerjoin(Product, Product.id == CampaignPatientLead.product_id)
        .where(CampaignPatientLead.company_id == user.company_id)
    )
    if campaign_id:
        stmt = stmt.where(CampaignPatientLead.campaign_id == campaign_id)
    if product_id:
        stmt = stmt.where(CampaignPatientLead.product_id == product_id)
    if doctor_id:
        stmt = stmt.where(CampaignPatientLead.doctor_id == doctor_id)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                CampaignPatientLead.patient_name.ilike(pat),
                CampaignPatientLead.phone.ilike(pat),
                Doctor.name.ilike(pat),
            )
        )
    stmt = stmt.order_by(CampaignPatientLead.submitted_at.desc()).limit(500)
    rows = (await db.execute(stmt)).all()

    role_code = (user.role.code if user.role else "").lower()
    if role_code not in {RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value}:
        assigned_doc_ids, assigned_doc_names = await _get_scoped_assigned_doctors(db, user)
        if not assigned_doc_ids and not assigned_doc_names:
            return []
        filtered_rows = []
        for row in rows:
            lead, c_title, p_name, d_name, u_name = row
            lead_norm_name = _normalize_doc_name(lead.doctor_name or d_name)
            if (lead.doctor_id and lead.doctor_id in assigned_doc_ids) or (lead_norm_name and lead_norm_name in assigned_doc_names):
                filtered_rows.append(row)
        rows = filtered_rows

    return [
        PatientLeadRead(
            id=lead.id,
            campaign_id=lead.campaign_id,
            campaign_title=c_title,
            product_id=lead.product_id,
            product_name=p_name,
            doctor_id=lead.doctor_id,
            doctor_name=lead.doctor_name or d_name,
            mr_user_id=lead.mr_user_id,
            mr_name=u_name,
            patient_name=lead.patient_name,
            phone=lead.phone,
            submitted_at=lead.submitted_at,
        )
        for lead, c_title, p_name, d_name, u_name in rows
    ]


@router.get("/patient-leads/export.csv")
async def export_patient_leads_csv(
    campaign_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> StreamingResponse:
    leads = await list_patient_leads(campaign_id=campaign_id, product_id=None, doctor_id=None, search=None, db=db, user=user)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Patient Name", "Phone", "Medicine / Product", "Campaign", "Doctor", "MR", "Submitted At"])
    for l in leads:
        writer.writerow([
            l.patient_name,
            l.phone,
            l.product_name or "",
            l.campaign_title or "",
            l.doctor_name or "",
            l.mr_name or "",
            l.submitted_at.isoformat(),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="campaign-patient-leads.csv"'},
    )


@router.post("/{campaign_id}/qr", response_model=DoctorQrRead)
async def create_campaign_qr(
    campaign_id: uuid.UUID,
    data: DoctorQrCreate | None = Body(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorQrRead:
    return await create_or_get_campaign_qr(campaign_id=campaign_id, data=data, db=db, user=user)


@router.post("/{campaign_id}/doctor-qr", response_model=DoctorQrRead)
async def create_or_get_campaign_qr(
    campaign_id: uuid.UUID,
    data: DoctorQrCreate | None = Body(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorQrRead:
    payload = data or DoctorQrCreate()
    campaign = await db.scalar(select(Campaign).where(Campaign.id == campaign_id))
    if not campaign:
        raise HTTPException(404, "Campaign not found")
    if campaign.owner_type == CampaignOwnerType.TENANT.value and campaign.owner_tenant_id != user.company_id and not _is_super_admin(user):
        raise HTTPException(403, "Forbidden")

    doc = None
    if payload.doctor_id:
        doc = await db.scalar(select(Doctor).where(Doctor.id == payload.doctor_id, Doctor.company_id == user.company_id))
        if not doc:
            raise HTTPException(404, "Doctor not found")

    resolved_product_id = payload.product_id or campaign.product_id
    product = await db.scalar(select(Product).where(Product.id == resolved_product_id, Product.company_id == user.company_id)) if resolved_product_id else None

    existing_stmt = select(CampaignDoctorQr).where(
        CampaignDoctorQr.company_id == user.company_id,
        CampaignDoctorQr.campaign_id == campaign_id,
        CampaignDoctorQr.mr_user_id == user.id,
    )
    if doc:
        existing_stmt = existing_stmt.where(CampaignDoctorQr.doctor_id == doc.id)
    else:
        existing_stmt = existing_stmt.where(CampaignDoctorQr.doctor_id.is_(None))
    existing = await db.scalar(existing_stmt)

    if existing:
        qr = existing
    else:
        qr = CampaignDoctorQr(
            company_id=user.company_id,
            campaign_id=campaign_id,
            product_id=product.id if product else None,
            doctor_id=doc.id if doc else None,
            mr_user_id=user.id,
            qr_token=f"QR-{uuid.uuid4().hex[:8].upper()}",
            is_active=True,
            form_config=payload.form_config or {},
        )
        db.add(qr)
        await db.commit()
        await db.refresh(qr)

    leads_count = int(
        (await db.scalar(select(func.count(CampaignPatientLead.id)).where(CampaignPatientLead.qr_id == qr.id))) or 0
    )
    return DoctorQrRead(
        id=qr.id,
        company_id=qr.company_id,
        campaign_id=qr.campaign_id,
        campaign_title=campaign.title,
        product_id=qr.product_id,
        product_name=product.name if product else None,
        doctor_id=qr.doctor_id,
        doctor_name=doc.name if doc else None,
        mr_user_id=qr.mr_user_id,
        mr_name=user.name,
        qr_token=qr.qr_token,
        scan_count=qr.scan_count,
        leads_count=leads_count,
        is_active=qr.is_active,
        form_config=qr.form_config or {},
        created_at=qr.created_at,
    )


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
    product_ids_update = updates.pop("product_ids", None)
    new_start = updates.get("start_at", campaign.start_at)
    new_end = updates.get("end_at", campaign.end_at)
    if new_end <= new_start:
        raise HTTPException(422, "end_at must be after start_at")
    for k, v in updates.items():
        setattr(campaign, k, v.strip() if k == "title" and isinstance(v, str) else v)
    if product_ids_update is not None:
        details = dict(campaign.audience_details or {})
        details["product_ids"] = [str(pid) for pid in product_ids_update]
        campaign.audience_details = details
        campaign.product_id = product_ids_update[0] if product_ids_update else None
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
    if campaign.product_ids is None:
        campaign.product_ids = []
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
    if campaign.product_ids is None:
        campaign.product_ids = []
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
    if campaign.product_ids is None:
        campaign.product_ids = []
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


@public_scan_router.get("/{qr_token}", response_model=PublicQrInfo)
async def get_public_qr_info(
    qr_token: str,
    db: AsyncSession = Depends(db_session),
) -> PublicQrInfo:
    clean_token = qr_token.strip().upper()
    row = (
        await db.execute(
            select(
                CampaignDoctorQr,
                Company.name.label("company_name"),
                Company.logo_url.label("company_logo_url"),
                Campaign,
                Product.name.label("product_name"),
                Doctor.name.label("doctor_name"),
            )
            .join(Company, Company.id == CampaignDoctorQr.company_id)
            .join(Campaign, Campaign.id == CampaignDoctorQr.campaign_id)
            .outerjoin(Doctor, Doctor.id == CampaignDoctorQr.doctor_id)
            .outerjoin(Product, Product.id == CampaignDoctorQr.product_id)
            .where(CampaignDoctorQr.qr_token == clean_token)
        )
    ).first()
    if not row:
        raise HTTPException(404, "QR code not found or expired")
    qr, company_name, company_logo_url, campaign_obj, product_name, doctor_name = row
    prod_ids = campaign_obj.product_ids
    product_names: list[str] = []
    if prod_ids:
        product_names = list((await db.scalars(select(Product.name).where(Product.id.in_(prod_ids)))).all())
    elif product_name:
        product_names = [product_name]
    return PublicQrInfo(
        qr_token=qr.qr_token,
        company_name=company_name,
        company_logo_url=company_logo_url,
        campaign_title=campaign_obj.title,
        campaign_body=campaign_obj.body,
        product_name=product_name or (product_names[0] if product_names else None),
        product_names=product_names,
        doctor_name=doctor_name,
        is_active=qr.is_active,
        form_config=qr.form_config or {},
    )


@public_scan_router.post("/{qr_token}/submit")
async def submit_public_patient_lead(
    qr_token: str,
    data: PatientLeadSubmit,
    db: AsyncSession = Depends(db_session),
) -> dict[str, str | bool]:
    qr = await db.scalar(select(CampaignDoctorQr).where(CampaignDoctorQr.qr_token == qr_token.strip().upper()))
    if not qr or not qr.is_active:
        raise HTTPException(404, "QR code not found or inactive")

    digits = re.sub(r"\D", "", data.phone or "")
    if len(digits) < 10 or len(digits) > 15:
        raise HTTPException(422, "Please enter a valid 10-digit phone number")
    clean_phone = digits[-10:] if len(digits) > 10 and digits.startswith("91") else digits

    matched_doctor_id = qr.doctor_id
    if not matched_doctor_id and data.doctor_name:
        target_norm = _normalize_doc_name(data.doctor_name)
        if target_norm:
            comp_docs = (
                await db.execute(select(Doctor.id, Doctor.name).where(Doctor.company_id == qr.company_id))
            ).all()
            for did, dname in comp_docs:
                if _normalize_doc_name(dname) == target_norm:
                    matched_doctor_id = did
                    break

    lead = CampaignPatientLead(
        company_id=qr.company_id,
        qr_id=qr.id,
        campaign_id=qr.campaign_id,
        product_id=qr.product_id,
        doctor_id=matched_doctor_id,
        mr_user_id=qr.mr_user_id,
        patient_name=data.patient_name.strip(),
        phone=clean_phone,
        doctor_name=data.doctor_name,
    )
    db.add(lead)
    await db.execute(
        update(CampaignDoctorQr)
        .where(CampaignDoctorQr.id == qr.id)
        .values(scan_count=CampaignDoctorQr.scan_count + 1)
    )
    await db.commit()
    lead_msg = f"Patient {lead.patient_name} ({lead.phone}) registered{f' for {lead.doctor_name}' if lead.doctor_name else ''}."
    if qr.mr_user_id:
        await notification_service.safe_notify_user(
            db,
            company_id=qr.company_id,
            recipient_user_id=qr.mr_user_id,
            type="campaign_patient_lead",
            title="New Campaign QR Patient Lead",
            message=lead_msg,
            severity="success",
            entity_type="campaign_patient_lead",
            entity_id=lead.id,
            action_url="/campaign-qr",
        )
    await notification_service.notify_role(
        db,
        company_id=qr.company_id,
        role_codes=["admin", "super_admin"],
        payload_builder=lambda recipient: NotificationCreate(
            recipient_user_id=recipient.id,
            type="campaign_patient_lead",
            title="New Campaign QR Patient Lead",
            message=lead_msg,
            severity="info",
            entity_type="campaign_patient_lead",
            entity_id=lead.id,
            action_url="/campaign-qr",
        ),
    )
    cfg = qr.form_config or {}
    custom_msg = (cfg.get("success_message") or "").strip()
    if not custom_msg:
        prod_name = await db.scalar(select(Product.name).where(Product.id == qr.product_id)) if qr.product_id else None
        camp_title = await db.scalar(select(Campaign.title).where(Campaign.id == qr.campaign_id))
        prog_name = prod_name or camp_title or "Doremax"
        custom_msg = f"Thank you for registering with the {prog_name} Patient Benefit Program. Your details have been successfully submitted."
    return {"ok": True, "message": custom_msg}
