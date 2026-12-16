from __future__ import annotations

import csv
import io
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role, current_user, db_session
from app.models.doctor_operations import DoctorBrf, DoctorBrfChemist, DoctorBrfHistory, DoctorBrfItem
from app.models.master import Doctor, Product, Retailer
from app.models.user import RoleCode, User
from app.services.hierarchy_snapshot_service import build_hierarchy_snapshot, get_visible_user_ids

router = APIRouter(prefix="/brf", tags=["brf"])


class BrfChemistInput(BaseModel):
    chemist_index: int = Field(ge=1)
    retailer_id: uuid.UUID | None = None
    chemist_name: str
    place_area: str | None = None
    contact_person: str | None = None
    mobile_no: str | None = None
    stockist_name: str | None = None
    patients_served_per_month: str | None = None


class BrfItemInput(BaseModel):
    product_id: uuid.UUID | None = None
    product_name: str
    pts_snapshot: Decimal | None = None
    chemist_quantities: dict[str, int] = Field(default_factory=dict)


class BrfFormCreate(BaseModel):
    doctor_id: uuid.UUID
    brf_month: str = Field(pattern=r"^\d{4}-\d{2}$")
    period_label: str = "MONTH(1-25TH)"
    speciality: str | None = None
    doctor_phone: str | None = None
    be_user_id: uuid.UUID | None = None
    jr_abm_user_id: uuid.UUID | None = None
    sr_abm_user_id: uuid.UUID | None = None
    business_potential: Decimal = Decimal("0.00")
    last_month_support: Decimal | None = None
    remarks: str | None = None
    status: str = "submitted"
    chemists: list[BrfChemistInput] = Field(default_factory=list)
    items: list[BrfItemInput] = Field(default_factory=list)


class BrfReviewInput(BaseModel):
    status: str = Field(pattern="^(approved|rejected|returned_for_correction)$")
    approval_comments: str | None = None


def _serialize_brf(brf: DoctorBrf) -> dict:
    return {
        "id": str(brf.id),
        "doctor_id": str(brf.doctor_id),
        "doctor_name": brf.doctor_name,
        "user_id": str(brf.user_id),
        "user_name": brf.user_name,
        "be_user_id": str(brf.be_user_id) if brf.be_user_id else None,
        "jr_abm_user_id": str(brf.jr_abm_user_id) if brf.jr_abm_user_id else None,
        "sr_abm_user_id": str(brf.sr_abm_user_id) if brf.sr_abm_user_id else None,
        "speciality": brf.speciality,
        "doctor_phone": brf.doctor_phone,
        "brf_date": brf.brf_date.isoformat(),
        "brf_month": brf.brf_month,
        "period_label": brf.period_label,
        "business_potential": float(brf.business_potential or 0),
        "last_month_support": float(brf.last_month_support or 0),
        "current_support": float(brf.current_support or 0),
        "increment_amount": float(brf.increment_amount or 0),
        "achievement_pct": float(brf.achievement_pct or 0),
        "status": brf.status,
        "approval_comments": brf.approval_comments,
        "resubmission_count": brf.resubmission_count or 0,
        "remarks": brf.remarks,
        "hierarchy_snapshot": brf.hierarchy_snapshot,
        "chemists": [
            {
                "id": str(c.id),
                "chemist_index": c.chemist_index,
                "retailer_id": str(c.retailer_id) if c.retailer_id else None,
                "chemist_name": c.chemist_name,
                "place_area": c.place_area,
                "contact_person": c.contact_person,
                "mobile_no": c.mobile_no,
                "stockist_name": c.stockist_name,
                "patients_served_per_month": c.patients_served_per_month,
            }
            for c in brf.chemists
        ],
        "items": [
            {
                "id": str(it.id),
                "product_id": str(it.product_id) if it.product_id else None,
                "product_name": it.product_name,
                "pts_snapshot": float(it.pts_snapshot or 0),
                "chemist_quantities": it.chemist_quantities or {},
                "total_qty": it.total_qty or 0,
                "total_pts_value": float(it.total_pts_value or 0),
            }
            for it in brf.items
        ],
        "history": [
            {
                "id": str(h.id),
                "action": h.action,
                "actor_user_id": str(h.actor_user_id) if h.actor_user_id else None,
                "comments": h.comments,
                "snapshot_total_pts": float(h.snapshot_total_pts or 0),
                "created_at": h.created_at.isoformat(),
            }
            for h in brf.history
        ],
    }


async def _populate_brf_children(
    db: AsyncSession,
    company_id: uuid.UUID,
    brf: DoctorBrf,
    chemists: list[BrfChemistInput],
    items: list[BrfItemInput],
) -> Decimal:
    brf.chemists.clear()
    for ch in chemists:
        brf.chemists.append(
            DoctorBrfChemist(
                chemist_index=ch.chemist_index,
                retailer_id=ch.retailer_id,
                chemist_name=ch.chemist_name.strip(),
                place_area=ch.place_area,
                contact_person=ch.contact_person,
                mobile_no=ch.mobile_no,
                stockist_name=ch.stockist_name,
                patients_served_per_month=ch.patients_served_per_month,
            )
        )

    product_ids = [it.product_id for it in items if it.product_id]
    products_map: dict[uuid.UUID, Product] = {}
    if product_ids:
        rows = (await db.scalars(select(Product).where(Product.company_id == company_id, Product.id.in_(product_ids)))).all()
        products_map = {p.id: p for p in rows}

    brf.items.clear()
    current_support = Decimal("0.00")
    for it in items:
        prod = products_map.get(it.product_id) if it.product_id else None
        pts = it.pts_snapshot
        if pts is None:
            pts = prod.current_pts if prod and prod.current_pts is not None else Decimal("0.0000")
        clean_qtys = {str(k): max(0, int(v or 0)) for k, v in (it.chemist_quantities or {}).items()}
        total_qty = sum(clean_qtys.values())
        total_pts = (Decimal(total_qty) * Decimal(pts)).quantize(Decimal("0.0001"))
        current_support += total_pts
        brf.items.append(
            DoctorBrfItem(
                product_id=it.product_id,
                product_name=(prod.name if prod else it.product_name).strip(),
                pts_snapshot=pts,
                chemist_quantities=clean_qtys,
                total_qty=total_qty,
                total_pts_value=total_pts,
            )
        )
    return current_support.quantize(Decimal("0.01"))


@router.get("/forms")
async def list_brf_forms(
    brf_month: str | None = None,
    doctor_id: uuid.UUID | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible_ids = await get_visible_user_ids(db, user)
    stmt = select(DoctorBrf).where(DoctorBrf.company_id == user.company_id)
    if visible_ids is not None:
        stmt = stmt.where(DoctorBrf.user_id.in_(visible_ids))
    if brf_month:
        stmt = stmt.where(DoctorBrf.brf_month == brf_month)
    if doctor_id:
        stmt = stmt.where(DoctorBrf.doctor_id == doctor_id)
    if status:
        stmt = stmt.where(DoctorBrf.status == status)
    rows = (await db.scalars(stmt.order_by(desc(DoctorBrf.brf_date), desc(DoctorBrf.created_at)).limit(200))).all()
    return [_serialize_brf(r) for r in rows]


@router.post("/forms")
async def create_brf_form(
    data: BrfFormCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    doc = await db.get(Doctor, data.doctor_id)
    if not doc or doc.company_id != user.company_id or doc.is_deleted:
        raise HTTPException(404, "Doctor not found")

    last_month = data.last_month_support
    if last_month is None:
        prev = await db.scalar(
            select(DoctorBrf)
            .where(
                DoctorBrf.company_id == user.company_id,
                DoctorBrf.doctor_id == data.doctor_id,
                DoctorBrf.brf_month < data.brf_month,
            )
            .order_by(desc(DoctorBrf.brf_month), desc(DoctorBrf.created_at))
        )
        last_month = prev.current_support if prev else Decimal("0.00")

    hierarchy_snap = await build_hierarchy_snapshot(db, user)
    brf = DoctorBrf(
        company_id=user.company_id,
        doctor_id=data.doctor_id,
        user_id=user.id,
        be_user_id=data.be_user_id or user.id,
        jr_abm_user_id=data.jr_abm_user_id or user.manager_id,
        sr_abm_user_id=data.sr_abm_user_id,
        speciality=data.speciality or getattr(doc, "speciality_name", None) or getattr(doc, "speciality", None),
        doctor_phone=data.doctor_phone or doc.phone,
        brf_date=date.today(),
        brf_month=data.brf_month,
        period_label=data.period_label,
        purpose=f"BRF {data.brf_month}",
        business_potential=data.business_potential,
        last_month_support=last_month,
        status=data.status if data.status in {"draft", "submitted"} else "submitted",
        remarks=data.remarks,
        hierarchy_snapshot=hierarchy_snap,
    )
    db.add(brf)
    await db.flush()
    current_support = await _populate_brf_children(db, user.company_id, brf, data.chemists, data.items)
    brf.current_support = current_support
    brf.expected_business = data.business_potential
    brf.actual_business = current_support
    brf.increment_amount = (current_support - Decimal(last_month or 0)).quantize(Decimal("0.01"))
    brf.achievement_pct = (
        ((current_support / Decimal(data.business_potential)) * Decimal("100")).quantize(Decimal("0.01"))
        if data.business_potential and Decimal(data.business_potential) > 0
        else Decimal("0.00")
    )
    brf.history.append(
        DoctorBrfHistory(
            action=brf.status,
            actor_user_id=user.id,
            comments=data.remarks,
            snapshot_total_pts=current_support,
            created_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()
    await db.refresh(brf)
    return _serialize_brf(brf)


@router.post("/forms/{brf_id}/resubmit")
async def resubmit_brf_form(
    brf_id: uuid.UUID,
    data: BrfFormCreate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    brf = await db.get(DoctorBrf, brf_id)
    if not brf or brf.company_id != user.company_id:
        raise HTTPException(404, "BRF not found")
    brf.business_potential = data.business_potential
    if data.last_month_support is not None:
        brf.last_month_support = data.last_month_support
    brf.remarks = data.remarks
    brf.status = "submitted"
    brf.resubmission_count = (brf.resubmission_count or 0) + 1
    current_support = await _populate_brf_children(db, user.company_id, brf, data.chemists, data.items)
    brf.current_support = current_support
    brf.actual_business = current_support
    brf.increment_amount = (current_support - Decimal(brf.last_month_support or 0)).quantize(Decimal("0.01"))
    brf.achievement_pct = (
        ((current_support / Decimal(brf.business_potential)) * Decimal("100")).quantize(Decimal("0.01"))
        if brf.business_potential and Decimal(brf.business_potential) > 0
        else Decimal("0.00")
    )
    brf.history.append(
        DoctorBrfHistory(
            action="resubmitted",
            actor_user_id=user.id,
            comments=data.remarks,
            snapshot_total_pts=current_support,
            created_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()
    await db.refresh(brf)
    return _serialize_brf(brf)


@router.post("/forms/{brf_id}/review")
async def review_brf_form(
    brf_id: uuid.UUID,
    data: BrfReviewInput,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    assert_role(user, RoleCode.ADMIN, RoleCode.MANAGER)
    brf = await db.get(DoctorBrf, brf_id)
    if not brf or brf.company_id != user.company_id:
        raise HTTPException(404, "BRF not found")
    brf.status = data.status
    brf.approval_comments = data.approval_comments
    brf.reviewed_by_user_id = user.id
    brf.reviewed_at = datetime.now(timezone.utc)
    brf.history.append(
        DoctorBrfHistory(
            action=data.status,
            actor_user_id=user.id,
            comments=data.approval_comments,
            snapshot_total_pts=brf.current_support or Decimal("0.00"),
            created_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()
    await db.refresh(brf)
    return _serialize_brf(brf)


@router.get("/tracking")
async def get_brf_tracking(
    brf_month: str | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    visible_ids = await get_visible_user_ids(db, user)
    stmt = select(DoctorBrf).where(DoctorBrf.company_id == user.company_id)
    if visible_ids is not None:
        stmt = stmt.where(DoctorBrf.user_id.in_(visible_ids))
    if brf_month:
        stmt = stmt.where(DoctorBrf.brf_month == brf_month)
    rows = (await db.scalars(stmt.order_by(desc(DoctorBrf.brf_month), desc(DoctorBrf.current_support)))).all()

    by_month: dict[str, dict[str, Any]] = {}
    by_product: dict[str, dict[str, Any]] = {}
    by_chemist: dict[str, dict[str, Any]] = {}

    for r in rows:
        m = r.brf_month or r.brf_date.strftime("%Y-%m")
        m_bucket = by_month.setdefault(m, {"month": m, "forms": 0, "potential": 0.0, "last_month": 0.0, "current_support": 0.0, "increment": 0.0})
        m_bucket["forms"] += 1
        m_bucket["potential"] += float(r.business_potential or 0)
        m_bucket["last_month"] += float(r.last_month_support or 0)
        m_bucket["current_support"] += float(r.current_support or 0)
        m_bucket["increment"] += float(r.increment_amount or 0)

        chem_map = {str(c.chemist_index): c.chemist_name for c in r.chemists}
        for it in r.items:
            p_bucket = by_product.setdefault(it.product_name, {"product_name": it.product_name, "total_qty": 0, "total_pts_value": 0.0})
            p_bucket["total_qty"] += int(it.total_qty or 0)
            p_bucket["total_pts_value"] += float(it.total_pts_value or 0)

            for idx, qty in (it.chemist_quantities or {}).items():
                if not qty:
                    continue
                cname = chem_map.get(str(idx), f"Chemist {idx}")
                c_bucket = by_chemist.setdefault(cname, {"chemist_name": cname, "total_qty": 0, "total_pts_value": 0.0})
                c_bucket["total_qty"] += int(qty)
                c_bucket["total_pts_value"] += int(qty) * float(it.pts_snapshot or 0)

    return {
        "month_comparison": sorted(by_month.values(), key=lambda x: x["month"], reverse=True),
        "product_analysis": sorted(by_product.values(), key=lambda x: x["total_pts_value"], reverse=True),
        "chemist_analysis": sorted(by_chemist.values(), key=lambda x: x["total_pts_value"], reverse=True),
        "total_forms": len(rows),
    }


@router.get("/forms/{brf_id}/export.csv")
async def export_brf_grid_csv(
    brf_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Response:
    brf = await db.get(DoctorBrf, brf_id)
    if not brf or brf.company_id != user.company_id:
        raise HTTPException(404, "BRF not found")

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["", "BUSINESS FORMAT"])
    w.writerow([])
    w.writerow(["Name of the Dr.", brf.doctor_name or "", "", "Speciality", brf.speciality or ""])
    w.writerow(["NAME", brf.user_name or "", "", "BRF MONTH", brf.brf_month or ""])
    w.writerow([brf.period_label or "MONTH(1-25TH)", brf.brf_month or "", "", "PH NO", brf.doctor_phone or "", "", "Increment", float(brf.increment_amount or 0)])
    w.writerow(["Business Potential", float(brf.business_potential or 0), "", "Current Support:", float(brf.current_support or 0), "", "Last Month", float(brf.last_month_support or 0)])
    w.writerow([])

    chemists = sorted(brf.chemists, key=lambda c: c.chemist_index)
    w.writerow(["", "", ""] + [f"Chemist {c.chemist_index}" for c in chemists])
    w.writerow(["Name of the Chemist", "", ""] + [c.chemist_name for c in chemists])
    w.writerow(["Place and area", "", ""] + [c.place_area or "" for c in chemists])
    w.writerow(["Contact Person Name", "", ""] + [c.contact_person or "" for c in chemists])
    w.writerow(["Mob No", "", ""] + [c.mobile_no or "" for c in chemists])
    w.writerow(["Stockist", "", ""] + [c.stockist_name or "" for c in chemists])
    w.writerow(["Number of patient served / month", "", ""] + [c.patients_served_per_month or "" for c in chemists])
    w.writerow(["SL NO", "Product Name", "PTS"] + ["Quantity" for _ in chemists] + ["TOTAL QTY", "TOTAL PTS VALUE"])

    grand_qty = 0
    grand_val = Decimal("0.00")
    for idx, it in enumerate(brf.items, start=1):
        qtys = [(it.chemist_quantities or {}).get(str(c.chemist_index), 0) or "" for c in chemists]
        grand_qty += int(it.total_qty or 0)
        grand_val += Decimal(it.total_pts_value or 0)
        w.writerow([idx, it.product_name, float(it.pts_snapshot or 0)] + qtys + [it.total_qty, float(it.total_pts_value or 0)])
    w.writerow(["", "TOTAL VALUE", ""] + ["" for _ in chemists] + [grand_qty, float(grand_val)])

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="brf-{brf.brf_month or "form"}-{brf.id}.csv"'},
    )


@router.post("/import-preview")
async def preview_brf_csv_import(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    raw = (await file.read()).decode("utf-8-sig", errors="replace")
    rows = list(csv.reader(io.StringIO(raw)))
    docs = (await db.scalars(select(Doctor).where(Doctor.company_id == user.company_id, Doctor.is_deleted.is_(False)))).all()
    prods = (await db.scalars(select(Product).where(Product.company_id == user.company_id, Product.is_deleted.is_(False)))).all()
    doc_by_name = {d.name.strip().lower(): d for d in docs}
    prod_by_name = {p.name.strip().lower(): p for p in prods}

    blocks: list[dict[str, Any]] = []
    i = 0
    while i < len(rows):
        row = rows[i]
        joined = ",".join(row).upper()
        if "NAME OF THE DR" in joined:
            dr_name = (row[1] if len(row) > 1 else "").strip()
            spec = (row[4] if len(row) > 4 else "").strip()
            block: dict[str, Any] = {
                "doctor_name": dr_name,
                "doctor_id": str(doc_by_name[dr_name.lower()].id) if dr_name.lower() in doc_by_name else None,
                "speciality": spec,
                "business_potential": 0.0,
                "last_month_support": 0.0,
                "chemists": [],
                "items": [],
                "warnings": [],
            }
            if not block["doctor_id"]:
                block["warnings"].append(f"Doctor '{dr_name}' not matched in master")
            j = i + 1
            while j < len(rows):
                r = rows[j]
                r_head = (r[0] if r else "").strip().upper()
                if "NAME OF THE DR" in ",".join(r).upper() or "BUSINESS FORMAT" in ",".join(r).upper():
                    break
                if r_head.startswith("BUSINESS POTENTIAL"):
                    for col_idx, cell in enumerate(r):
                        if "LAST MONTH" in cell.upper() and col_idx + 1 < len(r):
                            try:
                                block["last_month_support"] = float(r[col_idx + 1] or 0)
                            except ValueError:
                                pass
                    try:
                        if len(r) > 1 and r[1].strip():
                            block["business_potential"] = float(r[1])
                    except ValueError:
                        pass
                elif r_head == "NAME OF THE CHEMIST":
                    for idx_c, cname in enumerate(r[3:], start=1):
                        if cname.strip():
                            block["chemists"].append({"chemist_index": idx_c, "chemist_name": cname.strip()})
                elif r_head == "SL NO":
                    k = j + 1
                    while k < len(rows):
                        pr = rows[k]
                        if not pr or (pr[1] if len(pr) > 1 else "").strip().upper() == "TOTAL VALUE" or "BUSINESS FORMAT" in ",".join(pr).upper():
                            break
                        pname = (pr[1] if len(pr) > 1 else "").strip()
                        if pname:
                            try:
                                pts_val = float(pr[2] or 0) if len(pr) > 2 else 0.0
                            except ValueError:
                                pts_val = 0.0
                            c_qtys: dict[str, int] = {}
                            for ch in block["chemists"]:
                                col = 2 + ch["chemist_index"]
                                if col < len(pr) and pr[col].strip().isdigit():
                                    c_qtys[str(ch["chemist_index"])] = int(pr[col].strip())
                            if sum(c_qtys.values()) > 0:
                                matched_p = prod_by_name.get(pname.lower())
                                block["items"].append({
                                    "product_name": pname,
                                    "product_id": str(matched_p.id) if matched_p else None,
                                    "pts_snapshot": pts_val,
                                    "chemist_quantities": c_qtys,
                                })
                        k += 1
                    j = k
                j += 1
            blocks.append(block)
            i = j
            continue
        i += 1
    return {"blocks_found": len(blocks), "blocks": blocks}
