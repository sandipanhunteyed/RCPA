import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, has_permission, require_permissions
from app.core.security import utcnow
from app.models.doctor_operations import DoctorBrf, DoctorCall, DoctorCamp
from app.models.master import Doctor
from app.models.user import User
from app.services.audit_service import audit
from app.services.hierarchy_snapshot_service import build_hierarchy_snapshot
from app.services.notification_service import notification_service
from app.schemas.doctor_operations import (
    DoctorBrfCreate,
    DoctorBrfRead,
    DoctorBrfReview,
    DoctorCallCreate,
    DoctorCallRead,
    DoctorCampCreate,
    DoctorCampRead,
)

router = APIRouter(tags=["doctor-operations"])


@router.get("/doctor-camps", response_model=list[DoctorCampRead])
async def list_doctor_camps(
    doctor_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[DoctorCamp]:
    stmt = select(DoctorCamp).where(DoctorCamp.company_id == user.company_id)
    if doctor_id:
        stmt = stmt.where(DoctorCamp.doctor_id == doctor_id)
    if date_from:
        stmt = stmt.where(DoctorCamp.camp_date >= date_from)
    if date_to:
        stmt = stmt.where(DoctorCamp.camp_date <= date_to)
    stmt = stmt.order_by(DoctorCamp.camp_date.desc(), DoctorCamp.created_at.desc())
    return list((await db.scalars(stmt)).all())


@router.post("/doctor-camps", response_model=DoctorCampRead)
async def create_doctor_camp(
    data: DoctorCampCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorCamp:
    if data.client_uuid:
        existing = await db.scalar(
            select(DoctorCamp).where(DoctorCamp.company_id == user.company_id, DoctorCamp.client_uuid == data.client_uuid)
        )
        if existing:
            return existing
    doctor_name = data.doctor_name.strip()
    if data.doctor_id:
        doc = await db.scalar(select(Doctor).where(Doctor.id == data.doctor_id, Doctor.company_id == user.company_id))
        if not doc:
            raise HTTPException(404, "Doctor not found")
        if not doctor_name:
            doctor_name = doc.name
    hierarchy_snap = await build_hierarchy_snapshot(db, user)
    camp = DoctorCamp(
        company_id=user.company_id,
        doctor_id=data.doctor_id,
        created_by_user_id=user.id,
        camp_date=data.camp_date,
        doctor_name=doctor_name,
        venue=data.venue.strip(),
        start_time=data.start_time.strip(),
        end_time=data.end_time.strip(),
        patients_attended=data.patients_attended,
        prescriptions_generated=data.prescriptions_generated,
        business_generated_pts=data.business_generated_pts,
        pob_amount=data.pob_amount,
        notes=data.notes,
        client_uuid=data.client_uuid,
        prescription_items=data.prescription_items,
        check_in_latitude=data.check_in_latitude,
        check_in_longitude=data.check_in_longitude,
        hierarchy_snapshot=hierarchy_snap,
    )
    db.add(camp)
    await db.commit()
    await db.refresh(camp)
    await audit(db, user.company_id, user.id, "doctor_camp", camp.id, "create", after={"doctor_name": camp.doctor_name, "venue": camp.venue, "patients_attended": camp.patients_attended})
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="opd_camp_logged",
        title=f"OPD Camp logged by {user.name}",
        message=f"{user.name} logged OPD Camp with {camp.doctor_name} at {camp.venue} ({camp.patients_attended} patients).",
        severity="info",
        entity_type="doctor_camp",
        entity_id=camp.id,
        action_url="/camps",
    )
    return camp


@router.patch("/doctor-camps/{camp_id}", response_model=DoctorCampRead)
async def update_doctor_camp(
    camp_id: uuid.UUID,
    data: DoctorCampCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorCamp:
    camp = await db.scalar(select(DoctorCamp).where(DoctorCamp.id == camp_id, DoctorCamp.company_id == user.company_id))
    if not camp:
        raise HTTPException(404, "OPD Camp not found")
    doctor_name = data.doctor_name.strip()
    if data.doctor_id:
        doc = await db.scalar(select(Doctor).where(Doctor.id == data.doctor_id, Doctor.company_id == user.company_id))
        if doc:
            doctor_name = doc.name
    camp.doctor_id = data.doctor_id
    camp.doctor_name = doctor_name
    camp.camp_date = data.camp_date
    camp.venue = data.venue.strip()
    camp.start_time = data.start_time.strip()
    camp.end_time = data.end_time.strip()
    camp.patients_attended = data.patients_attended
    camp.prescriptions_generated = data.prescriptions_generated
    camp.business_generated_pts = data.business_generated_pts
    camp.pob_amount = data.pob_amount
    camp.notes = data.notes
    await db.commit()
    await db.refresh(camp)
    return camp


@router.delete("/doctor-camps/{camp_id}")
async def delete_doctor_camp(
    camp_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    camp = await db.scalar(select(DoctorCamp).where(DoctorCamp.id == camp_id, DoctorCamp.company_id == user.company_id))
    if not camp:
        raise HTTPException(404, "OPD Camp not found")
    await db.delete(camp)
    await db.commit()
    return {"deleted": True}


@router.get("/doctor-calls", response_model=list[DoctorCallRead])
async def list_doctor_calls(
    doctor_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[DoctorCall]:
    if not has_permission(user, "doctor_visits.view", "doctors.view"):
        raise HTTPException(403, "Insufficient permissions for Doctor Visits")
    stmt = select(DoctorCall).where(DoctorCall.company_id == user.company_id)
    if doctor_id:
        stmt = stmt.where(DoctorCall.doctor_id == doctor_id)
    stmt = stmt.order_by(DoctorCall.call_date.desc(), DoctorCall.created_at.desc())
    return list((await db.scalars(stmt)).all())


@router.post("/doctor-calls", response_model=DoctorCallRead)
async def create_doctor_call(
    data: DoctorCallCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorCall:
    if not has_permission(user, "doctor_visits.create", "doctors.create", "doctors.view"):
        raise HTTPException(403, "Insufficient permissions for Doctor Visits")
    doc = await db.scalar(select(Doctor).where(Doctor.id == data.doctor_id, Doctor.company_id == user.company_id))
    if not doc:
        raise HTTPException(404, "Doctor not found")
    call = DoctorCall(
        company_id=user.company_id,
        doctor_id=data.doctor_id,
        user_id=user.id,
        practice_location_id=data.practice_location_id,
        call_date=data.call_date,
        call_type=data.call_type,
        products_discussed=data.products_discussed,
        samples_given=data.samples_given,
        pob_amount=data.pob_amount,
        next_follow_up_date=data.next_follow_up_date,
        notes=data.notes,
    )
    db.add(call)
    await db.commit()
    await db.refresh(call)
    return call


@router.get("/doctor-brfs", response_model=list[DoctorBrfRead])
async def list_doctor_brfs(
    doctor_id: uuid.UUID | None = Query(default=None),
    status: str | None = Query(default=None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[DoctorBrf]:
    stmt = select(DoctorBrf).where(DoctorBrf.company_id == user.company_id)
    if doctor_id:
        stmt = stmt.where(DoctorBrf.doctor_id == doctor_id)
    if status:
        stmt = stmt.where(DoctorBrf.status == status)
    stmt = stmt.order_by(DoctorBrf.brf_date.desc(), DoctorBrf.created_at.desc())
    return list((await db.scalars(stmt)).all())


@router.post("/doctor-brfs", response_model=DoctorBrfRead)
async def create_doctor_brf(
    data: DoctorBrfCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> DoctorBrf:
    doc = await db.scalar(select(Doctor).where(Doctor.id == data.doctor_id, Doctor.company_id == user.company_id))
    if not doc:
        raise HTTPException(404, "Doctor not found")
    brf = DoctorBrf(
        company_id=user.company_id,
        doctor_id=data.doctor_id,
        user_id=user.id,
        brf_date=data.brf_date,
        purpose=data.purpose.strip(),
        requested_amount=data.requested_amount,
        expected_business=data.expected_business,
        actual_business=data.actual_business,
        status="pending",
        remarks=data.remarks,
    )
    db.add(brf)
    await db.commit()
    await db.refresh(brf)
    await audit(db, user.company_id, user.id, "doctor_brf", brf.id, "create", after={"purpose": brf.purpose, "requested_amount": str(brf.requested_amount), "status": brf.status})
    await db.commit()
    await notification_service.safe_notify_managers(
        db,
        company_id=user.company_id,
        subject_user=user,
        type="doctor_brf_submitted",
        title=f"Doctor BRF submitted by {user.name}",
        message=f"{user.name} submitted Doctor BRF for Rs. {brf.requested_amount} ({brf.purpose}).",
        severity="info",
        entity_type="doctor_brf",
        entity_id=brf.id,
        action_url="/doctor-brf",
    )
    return brf


@router.post("/doctor-brfs/{brf_id}/review", response_model=DoctorBrfRead)
async def review_doctor_brf(
    brf_id: uuid.UUID,
    data: DoctorBrfReview,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("doctors.edit")),
) -> DoctorBrf:
    brf = await db.scalar(select(DoctorBrf).where(DoctorBrf.id == brf_id, DoctorBrf.company_id == user.company_id))
    if not brf:
        raise HTTPException(404, "BRF not found")
    brf.status = data.status
    if data.actual_business is not None:
        brf.actual_business = data.actual_business
    if data.remarks is not None:
        brf.remarks = data.remarks
    brf.reviewed_by_user_id = user.id
    brf.reviewed_at = utcnow()
    await db.commit()
    await db.refresh(brf)
    await audit(db, user.company_id, user.id, "doctor_brf", brf.id, f"review_{brf.status}", after={"status": brf.status, "actual_business": str(brf.actual_business)})
    await db.commit()
    await notification_service.safe_notify_user(
        db,
        company_id=user.company_id,
        recipient_user_id=brf.user_id,
        type=f"doctor_brf_{brf.status}",
        title=f"Doctor BRF {brf.status.replace('_', ' ').title()}",
        message=f"Your Doctor BRF ({brf.purpose}) was marked {brf.status} by {user.name}.",
        severity="success" if brf.status == "approved" else "warning",
        entity_type="doctor_brf",
        entity_id=brf.id,
        action_url="/doctor-brf",
    )
    return brf
