from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.models.field_visits import DoctorVisit, FieldMeeting, StockistVisit
from app.models.master import Doctor, Retailer
from app.models.user import User
from app.models.visit_template import VisitTemplate, VisitTemplateVersion
from app.services.audit_service import audit
from app.services.hierarchy_snapshot_service import build_hierarchy_snapshot, get_visible_user_ids
from app.services.notification_service import notification_service

router = APIRouter(tags=["field-visits"])


def _ref(prefix: str) -> str:
    return f"{prefix}-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:5].upper()}"


async def _latest_template_snapshot(
    db: AsyncSession, company_id: uuid.UUID, visit_type: str
) -> tuple[uuid.UUID | None, dict | None]:
    tpl = await db.scalar(
        select(VisitTemplate)
        .where(
            VisitTemplate.company_id == company_id,
            VisitTemplate.visit_type == visit_type,
            VisitTemplate.is_active.is_(True),
            VisitTemplate.is_deleted.is_(False),
        )
        .order_by(desc(VisitTemplate.is_default), desc(VisitTemplate.updated_at))
    )
    if not tpl:
        return None, None
    latest_ver = await db.scalar(
        select(VisitTemplateVersion)
        .where(VisitTemplateVersion.template_id == tpl.id)
        .order_by(desc(VisitTemplateVersion.version_number))
    )
    if latest_ver:
        return latest_ver.id, latest_ver.snapshot_json
    snapshot = {
        "template_id": str(tpl.id),
        "template_name": tpl.name,
        "visit_type": tpl.visit_type,
        "version_number": tpl.version_number,
        "sections": [
            {
                "section_key": s.section_key,
                "label": s.label,
                "is_enabled": s.is_enabled,
                "fields": [
                    {
                        "field_key": f.field_key,
                        "label": f.label,
                        "field_type": f.field_type,
                        "required": f.required,
                        "visible": f.visible,
                        "options_json": f.options_json,
                    }
                    for f in s.fields
                    if f.visible
                ],
            }
            for s in tpl.sections
            if s.is_enabled
        ],
    }
    return None, snapshot


# ---------------------------------------------------------------------------
# Doctor Visits
# ---------------------------------------------------------------------------

class DoctorVisitCreate(BaseModel):
    client_uuid: str | None = None
    doctor_id: uuid.UUID
    practice_location_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    visit_date: date
    status: str = "submitted"
    check_in_latitude: Decimal | None = None
    check_in_longitude: Decimal | None = None
    check_out_latitude: Decimal | None = None
    check_out_longitude: Decimal | None = None
    products_detailed: list[dict[str, Any]] = Field(default_factory=list)
    samples_given: list[dict[str, Any]] = Field(default_factory=list)
    gifts_given: list[dict[str, Any]] = Field(default_factory=list)
    pob_amount: Decimal = Decimal("0.00")
    next_follow_up_date: date | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    attachments: list[dict[str, Any]] = Field(default_factory=list)


class DoctorVisitUpdate(BaseModel):
    practice_location_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    visit_date: date | None = None
    status: str | None = None
    check_out_latitude: Decimal | None = None
    check_out_longitude: Decimal | None = None
    products_detailed: list[dict[str, Any]] | None = None
    samples_given: list[dict[str, Any]] | None = None
    gifts_given: list[dict[str, Any]] | None = None
    pob_amount: Decimal | None = None
    next_follow_up_date: date | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] | None = None
    attachments: list[dict[str, Any]] | None = None


def _serialize_doctor_visit(v: DoctorVisit) -> dict:
    return {
        "id": str(v.id),
        "visit_reference": v.visit_reference,
        "client_uuid": v.client_uuid,
        "doctor_id": str(v.doctor_id),
        "doctor_name": v.doctor_name,
        "practice_location_id": str(v.practice_location_id) if v.practice_location_id else None,
        "territory_id": str(v.territory_id) if v.territory_id else None,
        "territory_name": v.territory_name,
        "beat_id": str(v.beat_id) if v.beat_id else None,
        "beat_name": v.beat_name,
        "mr_user_id": str(v.mr_user_id),
        "mr_name": v.mr_name,
        "visit_date": v.visit_date.isoformat(),
        "status": v.status,
        "started_at": v.started_at.isoformat() if v.started_at else None,
        "completed_at": v.completed_at.isoformat() if v.completed_at else None,
        "check_in_latitude": float(v.check_in_latitude) if v.check_in_latitude is not None else None,
        "check_in_longitude": float(v.check_in_longitude) if v.check_in_longitude is not None else None,
        "check_out_latitude": float(v.check_out_latitude) if v.check_out_latitude is not None else None,
        "check_out_longitude": float(v.check_out_longitude) if v.check_out_longitude is not None else None,
        "products_detailed": v.products_detailed or [],
        "samples_given": v.samples_given or [],
        "gifts_given": v.gifts_given or [],
        "pob_amount": float(v.pob_amount or 0),
        "next_follow_up_date": v.next_follow_up_date.isoformat() if v.next_follow_up_date else None,
        "remarks": v.remarks,
        "custom_values": v.custom_values or {},
        "attachments": v.attachments or [],
        "template_version_id": str(v.template_version_id) if v.template_version_id else None,
        "template_snapshot": v.template_snapshot,
        "hierarchy_snapshot": v.hierarchy_snapshot,
        "created_at": v.created_at.isoformat() if v.created_at else None,
    }


@router.get("/doctor-visits")
async def list_doctor_visits(
    visit_date: date | None = None,
    doctor_id: uuid.UUID | None = None,
    mr_user_id: uuid.UUID | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible_ids = await get_visible_user_ids(db, user)
    stmt = select(DoctorVisit).where(DoctorVisit.company_id == user.company_id)
    if visible_ids is not None:
        stmt = stmt.where(DoctorVisit.mr_user_id.in_(visible_ids))
    if visit_date:
        stmt = stmt.where(DoctorVisit.visit_date == visit_date)
    if doctor_id:
        stmt = stmt.where(DoctorVisit.doctor_id == doctor_id)
    if mr_user_id:
        stmt = stmt.where(DoctorVisit.mr_user_id == mr_user_id)
    if status:
        stmt = stmt.where(DoctorVisit.status == status)
    rows = (await db.scalars(stmt.order_by(desc(DoctorVisit.visit_date), desc(DoctorVisit.created_at)).limit(300))).all()
    return [_serialize_doctor_visit(r) for r in rows]


@router.post("/doctor-visits")
async def create_doctor_visit(
    data: DoctorVisitCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    if data.client_uuid:
        existing = await db.scalar(
            select(DoctorVisit).where(
                DoctorVisit.company_id == user.company_id,
                DoctorVisit.client_uuid == data.client_uuid,
            )
        )
        if existing:
            return _serialize_doctor_visit(existing)

    doc = await db.get(Doctor, data.doctor_id)
    if not doc or doc.company_id != user.company_id or doc.is_deleted:
        raise HTTPException(404, "Doctor not found")

    tpl_ver_id, tpl_snapshot = await _latest_template_snapshot(db, user.company_id, "doctor")
    hierarchy_snap = await build_hierarchy_snapshot(db, user)
    now = datetime.now(timezone.utc)
    visit = DoctorVisit(
        company_id=user.company_id,
        visit_reference=_ref("DV"),
        client_uuid=data.client_uuid,
        doctor_id=data.doctor_id,
        practice_location_id=data.practice_location_id,
        territory_id=data.territory_id or user.territory_id,
        beat_id=data.beat_id or user.beat_id,
        mr_user_id=user.id,
        visit_date=data.visit_date,
        status=data.status or "submitted",
        started_at=now,
        completed_at=now if data.status == "submitted" else None,
        check_in_latitude=data.check_in_latitude,
        check_in_longitude=data.check_in_longitude,
        check_out_latitude=data.check_out_latitude,
        check_out_longitude=data.check_out_longitude,
        products_detailed=data.products_detailed,
        samples_given=data.samples_given,
        gifts_given=data.gifts_given,
        pob_amount=data.pob_amount,
        next_follow_up_date=data.next_follow_up_date,
        remarks=data.remarks,
        custom_values=data.custom_values,
        attachments=data.attachments,
        template_version_id=tpl_ver_id,
        template_snapshot=tpl_snapshot,
        hierarchy_snapshot=hierarchy_snap,
    )
    db.add(visit)
    await db.commit()
    await db.refresh(visit)
    await audit(db, user.company_id, user.id, "doctor_visit", visit.id, "create", after={"visit_reference": visit.visit_reference, "visit_date": str(visit.visit_date), "pob_amount": str(visit.pob_amount)})
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="doctor_visit_submitted",
        title=f"Doctor Visit by {user.name}",
        message=f"{user.name} submitted Doctor Visit ({visit.visit_reference}) on {visit.visit_date}.",
        severity="info",
        entity_type="doctor_visit",
        entity_id=visit.id,
        action_url="/submitted-visits",
    )
    return _serialize_doctor_visit(visit)


@router.patch("/doctor-visits/{visit_id}")
async def update_doctor_visit(
    visit_id: uuid.UUID,
    data: DoctorVisitUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    visit = await db.get(DoctorVisit, visit_id)
    if not visit or visit.company_id != user.company_id:
        raise HTTPException(404, "Doctor visit not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(visit, k, v)
    if data.status == "submitted" and not visit.completed_at:
        visit.completed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(visit)
    return _serialize_doctor_visit(visit)


@router.delete("/doctor-visits/{visit_id}")
async def delete_doctor_visit(
    visit_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    visit = await db.get(DoctorVisit, visit_id)
    if not visit or visit.company_id != user.company_id:
        raise HTTPException(404, "Doctor visit not found")
    await db.delete(visit)
    await db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# Stockist Visits
# ---------------------------------------------------------------------------

class StockistVisitCreate(BaseModel):
    client_uuid: str | None = None
    stockist_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    visit_date: date
    status: str = "submitted"
    check_in_latitude: Decimal | None = None
    check_in_longitude: Decimal | None = None
    check_out_latitude: Decimal | None = None
    check_out_longitude: Decimal | None = None
    primary_order_amount: Decimal = Decimal("0.00")
    payment_collected: Decimal = Decimal("0.00")
    outstanding_amount: Decimal = Decimal("0.00")
    stock_checked: list[dict[str, Any]] = Field(default_factory=list)
    remarks: str | None = None
    custom_values: dict[str, Any] = Field(default_factory=dict)
    attachments: list[dict[str, Any]] = Field(default_factory=list)


class StockistVisitUpdate(BaseModel):
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    visit_date: date | None = None
    status: str | None = None
    check_out_latitude: Decimal | None = None
    check_out_longitude: Decimal | None = None
    primary_order_amount: Decimal | None = None
    payment_collected: Decimal | None = None
    outstanding_amount: Decimal | None = None
    stock_checked: list[dict[str, Any]] | None = None
    remarks: str | None = None
    custom_values: dict[str, Any] | None = None
    attachments: list[dict[str, Any]] | None = None


def _serialize_stockist_visit(v: StockistVisit) -> dict:
    return {
        "id": str(v.id),
        "visit_reference": v.visit_reference,
        "client_uuid": v.client_uuid,
        "stockist_id": str(v.stockist_id),
        "stockist_name": v.stockist_name,
        "territory_id": str(v.territory_id) if v.territory_id else None,
        "territory_name": v.territory_name,
        "beat_id": str(v.beat_id) if v.beat_id else None,
        "beat_name": v.beat_name,
        "mr_user_id": str(v.mr_user_id),
        "mr_name": v.mr_name,
        "visit_date": v.visit_date.isoformat(),
        "status": v.status,
        "started_at": v.started_at.isoformat() if v.started_at else None,
        "completed_at": v.completed_at.isoformat() if v.completed_at else None,
        "check_in_latitude": float(v.check_in_latitude) if v.check_in_latitude is not None else None,
        "check_in_longitude": float(v.check_in_longitude) if v.check_in_longitude is not None else None,
        "check_out_latitude": float(v.check_out_latitude) if v.check_out_latitude is not None else None,
        "check_out_longitude": float(v.check_out_longitude) if v.check_out_longitude is not None else None,
        "primary_order_amount": float(v.primary_order_amount or 0),
        "payment_collected": float(v.payment_collected or 0),
        "outstanding_amount": float(v.outstanding_amount or 0),
        "stock_checked": v.stock_checked or [],
        "remarks": v.remarks,
        "custom_values": v.custom_values or {},
        "attachments": v.attachments or [],
        "template_version_id": str(v.template_version_id) if v.template_version_id else None,
        "template_snapshot": v.template_snapshot,
        "hierarchy_snapshot": v.hierarchy_snapshot,
        "created_at": v.created_at.isoformat() if v.created_at else None,
    }


@router.get("/stockist-visits")
async def list_stockist_visits(
    visit_date: date | None = None,
    stockist_id: uuid.UUID | None = None,
    mr_user_id: uuid.UUID | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible_ids = await get_visible_user_ids(db, user)
    stmt = select(StockistVisit).where(StockistVisit.company_id == user.company_id)
    if visible_ids is not None:
        stmt = stmt.where(StockistVisit.mr_user_id.in_(visible_ids))
    if visit_date:
        stmt = stmt.where(StockistVisit.visit_date == visit_date)
    if stockist_id:
        stmt = stmt.where(StockistVisit.stockist_id == stockist_id)
    if mr_user_id:
        stmt = stmt.where(StockistVisit.mr_user_id == mr_user_id)
    if status:
        stmt = stmt.where(StockistVisit.status == status)
    rows = (await db.scalars(stmt.order_by(desc(StockistVisit.visit_date), desc(StockistVisit.created_at)).limit(300))).all()
    return [_serialize_stockist_visit(r) for r in rows]


@router.post("/stockist-visits")
async def create_stockist_visit(
    data: StockistVisitCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    if data.client_uuid:
        existing = await db.scalar(
            select(StockistVisit).where(
                StockistVisit.company_id == user.company_id,
                StockistVisit.client_uuid == data.client_uuid,
            )
        )
        if existing:
            return _serialize_stockist_visit(existing)

    stockist = await db.get(Retailer, data.stockist_id)
    if not stockist or stockist.company_id != user.company_id or stockist.is_deleted:
        raise HTTPException(404, "Stockist / retailer not found")

    tpl_ver_id, tpl_snapshot = await _latest_template_snapshot(db, user.company_id, "stockist")
    hierarchy_snap = await build_hierarchy_snapshot(db, user)
    now = datetime.now(timezone.utc)
    visit = StockistVisit(
        company_id=user.company_id,
        visit_reference=_ref("SV"),
        client_uuid=data.client_uuid,
        stockist_id=data.stockist_id,
        territory_id=data.territory_id or user.territory_id,
        beat_id=data.beat_id or user.beat_id,
        mr_user_id=user.id,
        visit_date=data.visit_date,
        status=data.status or "submitted",
        started_at=now,
        completed_at=now if data.status == "submitted" else None,
        check_in_latitude=data.check_in_latitude,
        check_in_longitude=data.check_in_longitude,
        check_out_latitude=data.check_out_latitude,
        check_out_longitude=data.check_out_longitude,
        primary_order_amount=data.primary_order_amount,
        payment_collected=data.payment_collected,
        outstanding_amount=data.outstanding_amount,
        stock_checked=data.stock_checked,
        remarks=data.remarks,
        custom_values=data.custom_values,
        attachments=data.attachments,
        template_version_id=tpl_ver_id,
        template_snapshot=tpl_snapshot,
        hierarchy_snapshot=hierarchy_snap,
    )
    db.add(visit)
    await db.commit()
    await db.refresh(visit)
    await audit(db, user.company_id, user.id, "stockist_visit", visit.id, "create", after={"visit_reference": visit.visit_reference, "visit_date": str(visit.visit_date), "primary_order_amount": str(visit.primary_order_amount)})
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="stockist_visit_submitted",
        title=f"Stockist Visit by {user.name}",
        message=f"{user.name} submitted Stockist Visit ({visit.visit_reference}) on {visit.visit_date}.",
        severity="info",
        entity_type="stockist_visit",
        entity_id=visit.id,
        action_url="/submitted-visits",
    )
    return _serialize_stockist_visit(visit)


@router.patch("/stockist-visits/{visit_id}")
async def update_stockist_visit(
    visit_id: uuid.UUID,
    data: StockistVisitUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    visit = await db.get(StockistVisit, visit_id)
    if not visit or visit.company_id != user.company_id:
        raise HTTPException(404, "Stockist visit not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(visit, k, v)
    if data.status == "submitted" and not visit.completed_at:
        visit.completed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(visit)
    return _serialize_stockist_visit(visit)


@router.delete("/stockist-visits/{visit_id}")
async def delete_stockist_visit(
    visit_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    visit = await db.get(StockistVisit, visit_id)
    if not visit or visit.company_id != user.company_id:
        raise HTTPException(404, "Stockist visit not found")
    await db.delete(visit)
    await db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# Field Meetings (CME / Doctor Group / Team / RTM)
# ---------------------------------------------------------------------------

class FieldMeetingCreate(BaseModel):
    client_uuid: str | None = None
    meeting_type: str = "CME"
    title: str
    meeting_date: date
    start_time: str | None = None
    end_time: str | None = None
    venue: str | None = None
    doctor_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    attendees_count: int = 0
    attendee_names: list[str] = Field(default_factory=list)
    agenda: str | None = None
    outcome: str | None = None
    expenses_amount: Decimal = Decimal("0.00")
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    status: str = "completed"


def _serialize_meeting(m: FieldMeeting) -> dict:
    return {
        "id": str(m.id),
        "client_uuid": m.client_uuid,
        "user_id": str(m.user_id),
        "user_name": m.user_name,
        "meeting_type": m.meeting_type,
        "title": m.title,
        "meeting_date": m.meeting_date.isoformat(),
        "start_time": m.start_time,
        "end_time": m.end_time,
        "venue": m.venue,
        "doctor_id": str(m.doctor_id) if m.doctor_id else None,
        "doctor_name": m.doctor_name,
        "territory_id": str(m.territory_id) if m.territory_id else None,
        "attendees_count": m.attendees_count,
        "attendee_names": m.attendee_names or [],
        "agenda": m.agenda,
        "outcome": m.outcome,
        "expenses_amount": float(m.expenses_amount or 0),
        "latitude": float(m.latitude) if m.latitude is not None else None,
        "longitude": float(m.longitude) if m.longitude is not None else None,
        "status": m.status,
        "hierarchy_snapshot": m.hierarchy_snapshot,
    }


@router.get("/meetings")
async def list_meetings(
    meeting_date: date | None = None,
    meeting_type: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible_ids = await get_visible_user_ids(db, user)
    stmt = select(FieldMeeting).where(FieldMeeting.company_id == user.company_id)
    if visible_ids is not None:
        stmt = stmt.where(FieldMeeting.user_id.in_(visible_ids))
    if meeting_date:
        stmt = stmt.where(FieldMeeting.meeting_date == meeting_date)
    if meeting_type:
        stmt = stmt.where(FieldMeeting.meeting_type == meeting_type)
    rows = (await db.scalars(stmt.order_by(desc(FieldMeeting.meeting_date), desc(FieldMeeting.created_at)).limit(200))).all()
    return [_serialize_meeting(r) for r in rows]


@router.post("/meetings")
async def create_meeting(
    data: FieldMeetingCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    if data.client_uuid:
        existing = await db.scalar(
            select(FieldMeeting).where(
                FieldMeeting.company_id == user.company_id,
                FieldMeeting.client_uuid == data.client_uuid,
            )
        )
        if existing:
            return _serialize_meeting(existing)

    hierarchy_snap = await build_hierarchy_snapshot(db, user)
    meeting = FieldMeeting(
        company_id=user.company_id,
        client_uuid=data.client_uuid,
        user_id=user.id,
        meeting_type=data.meeting_type,
        title=data.title,
        meeting_date=data.meeting_date,
        start_time=data.start_time,
        end_time=data.end_time,
        venue=data.venue,
        doctor_id=data.doctor_id,
        territory_id=data.territory_id or user.territory_id,
        attendees_count=data.attendees_count,
        attendee_names=data.attendee_names,
        agenda=data.agenda,
        outcome=data.outcome,
        expenses_amount=data.expenses_amount,
        latitude=data.latitude,
        longitude=data.longitude,
        status=data.status,
        hierarchy_snapshot=hierarchy_snap,
    )
    db.add(meeting)
    await db.commit()
    await db.refresh(meeting)
    await audit(db, user.company_id, user.id, "field_meeting", meeting.id, "create", after={"meeting_type": meeting.meeting_type, "title": meeting.title, "meeting_date": str(meeting.meeting_date)})
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="meeting_logged",
        title=f"{meeting.meeting_type} logged by {user.name}",
        message=f"{user.name} logged {meeting.meeting_type}: {meeting.title} on {meeting.meeting_date}.",
        severity="info",
        entity_type="field_meeting",
        entity_id=meeting.id,
        action_url="/training" if meeting.meeting_type == "Training" else "/meetings",
    )
    return _serialize_meeting(meeting)


@router.patch("/meetings/{meeting_id}")
async def update_meeting(
    meeting_id: uuid.UUID,
    data: dict,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    meeting = await db.get(FieldMeeting, meeting_id)
    if not meeting or meeting.company_id != user.company_id:
        raise HTTPException(404, "Meeting not found")
    for field in ("meeting_type", "title", "start_time", "end_time", "venue", "agenda", "outcome", "status"):
        if field in data:
            setattr(meeting, field, data[field])
    if "meeting_date" in data and data["meeting_date"]:
        meeting.meeting_date = date.fromisoformat(str(data["meeting_date"]))
    if "doctor_id" in data:
        meeting.doctor_id = uuid.UUID(str(data["doctor_id"])) if data["doctor_id"] else None
    if "attendees_count" in data:
        meeting.attendees_count = int(data["attendees_count"] or 0)
    if "expenses_amount" in data:
        meeting.expenses_amount = Decimal(str(data["expenses_amount"] or 0))
    await db.commit()
    await db.refresh(meeting)
    return _serialize_meeting(meeting)


@router.delete("/meetings/{meeting_id}")
async def delete_meeting(
    meeting_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    meeting = await db.get(FieldMeeting, meeting_id)
    if not meeting or meeting.company_id != user.company_id:
        raise HTTPException(404, "Meeting not found")
    await db.delete(meeting)
    await db.commit()
    return {"deleted": True}
