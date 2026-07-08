import re
import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Competitor, Degree, Doctor, Hospital, Retailer, Speciality, Territory
from app.models.survey import SurveyTemplateField


def normalize_name(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").strip().lower())


def _string(value: Any) -> str | None:
    return str(value).strip() if value not in (None, "") else None


async def get_or_create_name(db: AsyncSession, model: type, company_id: uuid.UUID, name: str | None):
    if not name:
        return None
    existing = await db.scalar(select(model).where(model.company_id == company_id, model.name.ilike(name), model.is_deleted.is_(False)))
    if existing:
        return existing
    item = model(company_id=company_id, name=name)
    db.add(item)
    await db.flush()
    return item


async def upsert_masters_from_values(
    db: AsyncSession,
    company_id: uuid.UUID,
    product_id: uuid.UUID,
    fields: list[SurveyTemplateField],
    value_map: dict[str, Any],
) -> dict[str, uuid.UUID | None]:
    mapped: dict[str, Any] = {}
    for field in fields:
        if field.auto_master_mapping:
            mapped[field.auto_master_mapping] = value_map.get(field.field_key)

    territory = await get_or_create_name(db, Territory, company_id, _string(mapped.get("territory.area") or mapped.get("territory.name")))
    speciality = await get_or_create_name(db, Speciality, company_id, _string(mapped.get("doctor.speciality")))
    degree = await get_or_create_name(db, Degree, company_id, _string(mapped.get("doctor.degree")))

    hospital = None
    hospital_name = _string(mapped.get("hospital.name"))
    if hospital_name:
        hospital_norm = normalize_name(hospital_name)
        stmt = select(Hospital).where(Hospital.company_id == company_id, Hospital.normalized_name == hospital_norm, Hospital.is_deleted.is_(False))
        if territory:
            stmt = stmt.where(Hospital.territory_id == territory.id)
        hospital = await db.scalar(stmt)
        if not hospital:
            hospital = Hospital(company_id=company_id, name=hospital_name, normalized_name=hospital_norm, territory_id=getattr(territory, "id", None))
            db.add(hospital)
            await db.flush()

    retailer = None
    retailer_name = _string(mapped.get("retailer.name"))
    retailer_phone = _string(mapped.get("retailer.phone"))
    if retailer_name:
        retailer_norm = normalize_name(retailer_name)
        stmt = select(Retailer).where(Retailer.company_id == company_id, Retailer.is_deleted.is_(False))
        if retailer_phone and territory:
            stmt = stmt.where(Retailer.phone == retailer_phone, Retailer.territory_id == territory.id)
        else:
            stmt = stmt.where(Retailer.normalized_name == retailer_norm, Retailer.territory_id == getattr(territory, "id", None))
        retailer = await db.scalar(stmt)
        if not retailer:
            retailer = Retailer(
                company_id=company_id,
                name=retailer_name,
                normalized_name=retailer_norm,
                phone=retailer_phone,
                territory_id=getattr(territory, "id", None),
            )
            db.add(retailer)
            await db.flush()
        elif retailer_phone and not retailer.phone:
            retailer.phone = retailer_phone

    doctor = None
    doctor_name = _string(mapped.get("doctor.name"))
    if doctor_name:
        doctor_norm = normalize_name(doctor_name)
        stmt = select(Doctor).where(Doctor.company_id == company_id, Doctor.normalized_name == doctor_norm, Doctor.is_deleted.is_(False))
        if degree:
            stmt = stmt.where(Doctor.degree_id == degree.id)
        if hospital:
            stmt = stmt.where(Doctor.hospital_id == hospital.id)
        doctor = await db.scalar(stmt)
        if not doctor:
            doctor = Doctor(
                company_id=company_id,
                name=doctor_name,
                normalized_name=doctor_norm,
                speciality_id=getattr(speciality, "id", None),
                degree_id=getattr(degree, "id", None),
                hospital_id=getattr(hospital, "id", None),
            )
            db.add(doctor)
            await db.flush()

    for key, value in mapped.items():
        if key.startswith("competitor.") and key.endswith(".name") and _string(value):
            suffix = key.split(".")[1] if len(key.split(".")) > 2 else ""
            mrp = mapped.get(f"competitor.{suffix}.mrp") or mapped.get("competitor.mrp")
            comp = await db.scalar(select(Competitor).where(Competitor.company_id == company_id, Competitor.name.ilike(str(value)), Competitor.product_id == product_id, Competitor.is_deleted.is_(False)))
            if not comp:
                comp = Competitor(company_id=company_id, product_id=product_id, name=str(value), mrp=Decimal(str(mrp)) if mrp not in (None, "") else None)
                db.add(comp)

    return {
        "retailer_id": getattr(retailer, "id", None),
        "doctor_id": getattr(doctor, "id", None),
        "hospital_id": getattr(hospital, "id", None),
        "territory_id": getattr(territory, "id", None),
    }
