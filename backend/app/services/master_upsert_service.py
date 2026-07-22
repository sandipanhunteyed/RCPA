import re
import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Competitor, Degree, Doctor, Hospital, Retailer, Speciality, Territory
from app.models.master_request import MasterRequestType
from app.models.survey import SurveyTemplateField
from app.services.master_csv_service import next_doctor_code, normalize_indian_phone
from app.services.master_request_survey_support import OFFICIAL_MODEL_BY_MASTER_TYPE, master_reference_payload, survey_field_master_type


def normalize_name(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").strip().lower())


def _string(value: Any) -> str | None:
    return str(value).strip() if value not in (None, "") else None


def _reference_payload(value: Any, expected_type: MasterRequestType | None = None) -> dict[str, Any] | None:
    return master_reference_payload(value, expected_type)


async def _resolve_official_reference(db: AsyncSession, value: Any, expected_type: MasterRequestType | None):
    payload = _reference_payload(value, expected_type)
    if not payload or payload.get("source") != "official_master" or not payload.get("official_master_id") or expected_type is None:
        return None
    model = OFFICIAL_MODEL_BY_MASTER_TYPE.get(expected_type)
    if not model:
        return None
    try:
        row_id = uuid.UUID(str(payload["official_master_id"]))
    except (TypeError, ValueError):
        return None
    return await db.get(model, row_id)


def _is_pending_reference(value: Any, expected_type: MasterRequestType | None = None) -> bool:
    payload = _reference_payload(value, expected_type)
    return bool(payload and payload.get("source") == "master_request")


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
            raw_value = value_map.get(field.field_key)
            mapped[field.auto_master_mapping] = _reference_payload(raw_value, survey_field_master_type(field)) or raw_value

    territory_value = mapped.get("territory.area") or mapped.get("territory.name")
    territory = await _resolve_official_reference(db, territory_value, MasterRequestType.TERRITORY)
    if territory is None and not _is_pending_reference(territory_value, MasterRequestType.TERRITORY):
        territory = await get_or_create_name(db, Territory, company_id, _string(territory_value))

    speciality_value = mapped.get("doctor.speciality")
    speciality = None if isinstance(speciality_value, dict) else await get_or_create_name(db, Speciality, company_id, _string(speciality_value))
    degree_value = mapped.get("doctor.degree")
    degree = None if isinstance(degree_value, dict) else await get_or_create_name(db, Degree, company_id, _string(degree_value))

    hospital = await _resolve_official_reference(db, mapped.get("hospital.name"), MasterRequestType.HOSPITAL)
    hospital_name = None if _is_pending_reference(mapped.get("hospital.name"), MasterRequestType.HOSPITAL) else _string(mapped.get("hospital.name"))
    if hospital is None and hospital_name:
        hospital_norm = normalize_name(hospital_name)
        stmt = select(Hospital).where(Hospital.company_id == company_id, Hospital.normalized_name == hospital_norm, Hospital.is_deleted.is_(False))
        if territory:
            stmt = stmt.where(Hospital.territory_id == territory.id)
        hospital = await db.scalar(stmt)
        if not hospital:
            hospital = Hospital(company_id=company_id, name=hospital_name, normalized_name=hospital_norm, territory_id=getattr(territory, "id", None))
            db.add(hospital)
            await db.flush()

    retailer = await _resolve_official_reference(db, mapped.get("retailer.name"), MasterRequestType.RETAILER)
    retailer_name = None if _is_pending_reference(mapped.get("retailer.name"), MasterRequestType.RETAILER) else _string(mapped.get("retailer.name"))
    retailer_phone = _string(mapped.get("retailer.phone"))
    if retailer is None and retailer_name:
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

    doctor = await _resolve_official_reference(db, mapped.get("doctor.name"), MasterRequestType.DOCTOR)
    doctor_name = None if _is_pending_reference(mapped.get("doctor.name"), MasterRequestType.DOCTOR) else _string(mapped.get("doctor.name"))
    doctor_code = _string(mapped.get("doctor.code"))
    doctor_phone = _string(mapped.get("doctor.phone"))
    doctor_phone = normalize_indian_phone(doctor_phone) if doctor_phone else None
    if doctor is None and doctor_code:
        doctor_code = doctor_code.upper()
        doctor = await db.scalar(select(Doctor).where(Doctor.company_id == company_id, Doctor.doctor_code == doctor_code, Doctor.is_deleted.is_(False)))
    if doctor is None and doctor_name:
        doctor_norm = normalize_name(doctor_name)
        stmt = select(Doctor).where(Doctor.company_id == company_id, Doctor.normalized_name == doctor_norm, Doctor.is_deleted.is_(False))
        if degree:
            stmt = stmt.where(Doctor.degree_id == degree.id)
        if hospital:
            stmt = stmt.where(Doctor.hospital_id == hospital.id)
        doctor = await db.scalar(stmt)
    if doctor_name:
        if not doctor:
            doctor = Doctor(
                company_id=company_id,
                doctor_code=doctor_code or await next_doctor_code(db, company_id),
                name=doctor_name,
                normalized_name=normalize_name(doctor_name),
                speciality_id=getattr(speciality, "id", None),
                degree_id=getattr(degree, "id", None),
                hospital_id=getattr(hospital, "id", None),
                territory_id=getattr(territory, "id", None),
                phone=doctor_phone,
            )
            db.add(doctor)
            await db.flush()
        else:
            if doctor_code and not doctor.doctor_code:
                doctor.doctor_code = doctor_code
            if doctor_phone and not doctor.phone:
                doctor.phone = doctor_phone
            if territory and not doctor.territory_id:
                doctor.territory_id = territory.id
            if speciality and not doctor.speciality_id:
                doctor.speciality_id = speciality.id
            if degree and not doctor.degree_id:
                doctor.degree_id = degree.id
            if hospital and not doctor.hospital_id:
                doctor.hospital_id = hospital.id

    for key, value in mapped.items():
        if _is_pending_reference(value):
            continue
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
