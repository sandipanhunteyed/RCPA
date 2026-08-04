import uuid
from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Doctor, Hospital, Product, Retailer, Territory
from app.models.master_request import MasterRequestType
from app.models.survey import EntryStatus, SurveyEntry, SurveyTemplate, SurveyTemplateField
from app.models.user import User
from app.services.master_request_survey_support import PENDING_MASTER_REQUEST_STATUSES, master_reference_payload

DISPLAY_TZ = ZoneInfo("Asia/Kolkata")


def entry_value_to_python(value) -> str | int | float | dict | list | None:
    if value is None:
        return None
    if getattr(value, "value_json", None) not in (None, ""):
        return value.value_json
    if getattr(value, "value_text", None) not in (None, ""):
        return value.value_text
    if getattr(value, "value_number", None) is not None:
        number = value.value_number
        if isinstance(number, Decimal):
            return int(number) if number == number.to_integral_value() else float(number)
        return number
    return None


def _values_map(entry: SurveyEntry) -> dict[str, object]:
    return {value.field_key: entry_value_to_python(value) for value in entry.values}


def _reference_payload(value: object, expected_type: MasterRequestType | None = None) -> dict | None:
    return master_reference_payload(value, expected_type)


def _first_reference(values: dict[str, object], keys: list[str], expected_type: MasterRequestType | None = None) -> dict | None:
    for key in keys:
        payload = _reference_payload(values.get(key), expected_type)
        if payload:
            return payload
    return None


def _first_non_empty(values: dict[str, object], keys: list[str], expected_type: MasterRequestType | None = None) -> str | None:
    for key in keys:
        value = values.get(key)
        payload = _reference_payload(value, expected_type)
        if payload and payload.get("display_value"):
            return str(payload["display_value"])
        if value not in (None, "", [], {}):
            return str(value)
    return None


def _has_pending_master_requests(values: dict[str, object]) -> bool:
    for value in values.values():
        payload = _reference_payload(value)
        if not payload or payload.get("source") != "master_request":
            continue
        status = str(payload.get("request_status") or "").strip()
        if not payload.get("request_status") or status in PENDING_MASTER_REQUEST_STATUSES:
            return True
    return False


def _display_reference(entry: SurveyEntry) -> str:
    if entry.reference_code:
        return entry.reference_code
    local_dt = (entry.created_at or datetime.now(tz=DISPLAY_TZ)).astimezone(DISPLAY_TZ)
    return f"RCPA-{local_dt:%Y%m%d}-{str(entry.id).replace('-', '')[:4].upper()}"


async def next_entry_reference_code(db: AsyncSession, company_id: uuid.UUID, now: datetime) -> str:
    local_now = now.astimezone(DISPLAY_TZ)
    start_local = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    end_local = start_local + timedelta(days=1)
    start_utc = start_local.astimezone(ZoneInfo("UTC"))
    end_utc = end_local.astimezone(ZoneInfo("UTC"))
    count = await db.scalar(
        select(func.count()).select_from(SurveyEntry).where(
            SurveyEntry.company_id == company_id,
            SurveyEntry.created_at >= start_utc,
            SurveyEntry.created_at < end_utc,
        )
    )
    return f"RCPA-{local_now:%Y%m%d}-{int(count or 0) + 1:04d}"


async def serialize_entries(db: AsyncSession, entries: list[SurveyEntry]) -> list[dict]:
    if not entries:
        return []

    product_ids = {entry.product_id for entry in entries}
    template_ids = {entry.template_id for entry in entries}
    user_ids = {entry.submitted_by for entry in entries} | {entry.created_by for entry in entries if entry.created_by}
    retailer_ids = {entry.retailer_id for entry in entries if entry.retailer_id}
    doctor_ids = {entry.doctor_id for entry in entries if entry.doctor_id}
    hospital_ids = {entry.hospital_id for entry in entries if entry.hospital_id}
    territory_ids = {entry.territory_id for entry in entries if entry.territory_id}

    products = {item.id: item for item in (await db.scalars(select(Product).where(Product.id.in_(product_ids)))).all()} if product_ids else {}
    templates = {item.id: item for item in (await db.scalars(select(SurveyTemplate).where(SurveyTemplate.id.in_(template_ids)))).all()} if template_ids else {}
    users = {item.id: item for item in (await db.scalars(select(User).where(User.id.in_(user_ids)))).all()} if user_ids else {}
    retailers = {item.id: item for item in (await db.scalars(select(Retailer).where(Retailer.id.in_(retailer_ids)))).all()} if retailer_ids else {}
    doctors = {item.id: item for item in (await db.scalars(select(Doctor).where(Doctor.id.in_(doctor_ids)))).all()} if doctor_ids else {}
    hospitals = {item.id: item for item in (await db.scalars(select(Hospital).where(Hospital.id.in_(hospital_ids)))).all()} if hospital_ids else {}
    territories = {item.id: item for item in (await db.scalars(select(Territory).where(Territory.id.in_(territory_ids)))).all()} if territory_ids else {}

    template_counts_raw = (await db.execute(select(SurveyTemplateField.template_id, func.count()).where(SurveyTemplateField.template_id.in_(template_ids), SurveyTemplateField.is_active.is_(True)).group_by(SurveyTemplateField.template_id))) if template_ids else None
    template_counts = {template_id: count for template_id, count in template_counts_raw.all()} if template_counts_raw else {}

    payloads: list[dict] = []
    for entry in entries:
        values_map = _values_map(entry)
        product = products.get(entry.product_id)
        template = templates.get(entry.template_id)
        retailer = retailers.get(entry.retailer_id) if entry.retailer_id else None
        doctor = doctors.get(entry.doctor_id) if entry.doctor_id else None
        hospital = hospitals.get(entry.hospital_id) if entry.hospital_id else None
        territory = territories.get(entry.territory_id) if entry.territory_id else None
        submitter = users.get(entry.submitted_by)

        retailer_ref = _first_reference(values_map, ["retail_name", "retailer_name"], MasterRequestType.RETAILER)
        doctor_ref = _first_reference(values_map, ["new_dr_name", "doctor_name"], MasterRequestType.DOCTOR)
        hospital_ref = _first_reference(values_map, ["hospital_clinic_name", "hospital_name", "clinic_name"], MasterRequestType.HOSPITAL)
        territory_ref = _first_reference(values_map, ["area", "territory", "territory_name"], MasterRequestType.TERRITORY)

        retailer_name = getattr(retailer, "name", None) or (retailer_ref or {}).get("display_value") or _first_non_empty(values_map, ["retail_name", "retailer_name"], MasterRequestType.RETAILER)
        retailer_phone = getattr(retailer, "phone", None) or _first_non_empty(values_map, ["retail_contact_no", "retailer_phone", "phone"])
        doctor_name = getattr(doctor, "name", None) or (doctor_ref or {}).get("display_value") or _first_non_empty(values_map, ["new_dr_name", "doctor_name"], MasterRequestType.DOCTOR)
        doctor_code = getattr(doctor, "doctor_code", None) or _first_non_empty(values_map, ["doctor_code"])
        doctor_phone = getattr(doctor, "phone", None) or _first_non_empty(values_map, ["doctor_phone"])
        hospital_name = getattr(hospital, "name", None) or (hospital_ref or {}).get("display_value") or _first_non_empty(values_map, ["hospital_clinic_name", "hospital_name", "clinic_name"], MasterRequestType.HOSPITAL)
        area_name = getattr(territory, "area", None) or getattr(territory, "name", None) or (territory_ref or {}).get("display_value") or _first_non_empty(values_map, ["area", "territory", "territory_name"], MasterRequestType.TERRITORY)
        city = getattr(territory, "city", None) or getattr(doctor, "city", None) or _first_non_empty(values_map, ["city"])
        district = getattr(territory, "district", None) or getattr(doctor, "district", None)
        state = getattr(territory, "state", None) or getattr(doctor, "state", None)
        submitted_at = entry.submitted_at or (entry.updated_at if entry.status == EntryStatus.SUBMITTED else None)
        doctor_request_id = str((doctor_ref or {}).get("request_id") or "") or None
        doctor_request_status = str((doctor_ref or {}).get("request_status") or "") or None
        doctor_pending_display = str((doctor_ref or {}).get("display_value") or "") or None

        payloads.append(
            {
                "id": str(entry.id),
                "company_id": str(entry.company_id),
                "reference_code": entry.reference_code,
                "display_reference": _display_reference(entry),
                "product_id": str(entry.product_id),
                "product_name": getattr(product, "name", None),
                "template_id": str(entry.template_id),
                "template_name": getattr(template, "name", None),
                "created_by": str(entry.created_by) if entry.created_by else None,
                "submitted_by": str(entry.submitted_by),
                "submitted_by_name": getattr(submitter, "name", None),
                "submitted_by_email": getattr(submitter, "email", None),
                "status": entry.status.value,
                "retailer_id": str(entry.retailer_id) if entry.retailer_id else None,
                "retailer_name": retailer_name,
                "retailer_phone": retailer_phone,
                "doctor_id": str(entry.doctor_id) if entry.doctor_id else None,
                "doctor_name": doctor_name,
                "doctor_code": doctor_code,
                "doctor_phone": doctor_phone,
                "doctor_request_id": doctor_request_id,
                "doctor_request_status": doctor_request_status,
                "doctor_pending_display": doctor_pending_display,
                "hospital_id": str(entry.hospital_id) if entry.hospital_id else None,
                "hospital_name": hospital_name,
                "territory_id": str(entry.territory_id) if entry.territory_id else None,
                "area_name": area_name,
                "city": city,
                "district": district,
                "state": state,
                "gps_lat": entry.gps_lat,
                "gps_lng": entry.gps_lng,
                "created_at": entry.created_at,
                "updated_at": entry.updated_at,
                "submitted_at": submitted_at,
                "archived_at": entry.archived_at,
                "captured_fields_count": len([value for value in values_map.values() if value not in (None, "", [], {})]),
                "total_fields_count": int(template_counts.get(entry.template_id, 0)),
                "has_pending_master_requests": _has_pending_master_requests(values_map),
                "values": [
                    {
                        "id": str(value.id),
                        "field_id": str(value.field_id),
                        "field_key": value.field_key,
                        "value_text": value.value_text,
                        "value_number": value.value_number,
                        "value_json": value.value_json,
                    }
                    for value in entry.values
                ],
            }
        )
    return payloads
