import csv
import re
import uuid
from io import StringIO
from typing import Any

from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Doctor

MASTER_SAMPLE_SPECS: dict[str, dict[str, Any]] = {
    "products": {
        "filename": "product_master_sample.csv",
        "headers": ["name", "sku", "brand", "category", "pack", "strength", "description", "is_active"],
        "row": ["Absolvit LC", "ABSOLVIT-LC", "Example Brand", "Liver Care", "10x10", "500 mg", "Sample product", "true"],
    },
    "retailers": {
        "filename": "retailer_master_sample.csv",
        "headers": ["retailer_code", "name", "contact_person", "phone", "email", "address", "area", "city", "district", "state", "pincode", "is_active"],
        "row": ["RET-0001", "Sample Retailer", "Rahul Kumar", "9876543210", "retailer@example.com", "Main Road", "Kankarbagh", "Patna", "Patna", "Bihar", "800020", "true"],
    },
    "competitors": {
        "filename": "competitor_master_sample.csv",
        "headers": ["competitor_code", "name", "company", "product", "pack", "strength", "mrp", "ptr", "pts", "is_active"],
        "row": ["COMP-0001", "Competitor A", "Sample Pharma", "Absolvit LC", "10x10", "500 mg", "250.00", "210.00", "195.00", "true"],
    },
    "doctors": {
        "filename": "doctor_master_sample.csv",
        "headers": ["doctor_code", "name", "phone", "alternate_phone", "email", "registration_number", "degree", "speciality", "hospital", "clinic", "address", "area", "city", "district", "state", "pincode", "is_active"],
        "row": ["DOC-0001", "Dr Sample Kumar", "9876543210", "9123456789", "doctor@example.com", "MCI-123456", "MD", "Cardiology", "Sample Hospital", "Sample Clinic", "Main Road", "Kankarbagh", "Patna", "Patna", "Bihar", "800020", "true"],
    },
    "hospitals": {
        "filename": "hospital_master_sample.csv",
        "headers": ["hospital_code", "name", "type", "phone", "email", "address", "area", "city", "district", "state", "pincode", "is_active"],
        "row": ["HOSP-0001", "Sample Hospital", "Hospital", "9876543210", "hospital@example.com", "Main Road", "Kankarbagh", "Patna", "Patna", "Bihar", "800020", "true"],
    },
    "territories": {
        "filename": "territory_master_sample.csv",
        "headers": ["pincode", "area", "city", "district", "state", "region", "zone", "territory", "beat", "is_active"],
        "row": ["800020", "Kankarbagh", "Patna", "Patna", "Bihar", "East Region", "East Zone", "Patna Central", "Beat 1", "true"],
    },
    "specialities": {
        "filename": "speciality_master_sample.csv",
        "headers": ["code", "name", "description", "is_active"],
        "row": ["SPEC-CARD", "Cardiology", "Heart and cardiovascular speciality", "true"],
    },
    "degrees": {
        "filename": "degree_master_sample.csv",
        "headers": ["code", "name", "short_name", "description", "is_active"],
        "row": ["DEG-MD", "Doctor of Medicine", "MD", "Postgraduate medical degree", "true"],
    },
    "companies": {
        "filename": "company_master_sample.csv",
        "headers": ["code", "name", "phone", "email", "address", "gst", "pan", "website", "is_active"],
        "row": ["COMP001", "Sample Pharma Pvt Ltd", "9876543210", "info@example.com", "Patna Bihar", "10ABCDE1234F1Z5", "ABCDE1234F", "https://example.com", "true"],
    },
    "roles": {
        "filename": "role_master_sample.csv",
        "headers": ["name", "code", "description", "is_active"],
        "row": ["Field Staff/MR", "field_staff", "Default field force role", "true"],
    },
}

_PHONE_RE = re.compile(r"\D+")


def csv_response_with_headers(filename: str, headers: list[str], rows: list[dict[str, Any]], include_bom: bool = False) -> Response:
    buffer = StringIO()
    writer = csv.DictWriter(buffer, fieldnames=headers, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    content = buffer.getvalue()
    if include_bom:
        content = "\ufeff" + content
    return Response(content, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f"attachment; filename={filename}"})


def sample_csv_response(master_key: str) -> Response:
    spec = MASTER_SAMPLE_SPECS[master_key]
    row = dict(zip(spec["headers"], spec["row"], strict=True))
    return csv_response_with_headers(spec["filename"], spec["headers"], [row], include_bom=True)


def normalize_indian_phone(value: str | None) -> str | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    if "e+" in raw.lower():
        raise ValueError("Phone number must be entered as digits, not scientific notation")
    digits = _PHONE_RE.sub("", raw)
    if digits.startswith("91") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) != 10 or not digits.isdigit():
        raise ValueError("Phone number must contain exactly 10 digits")
    return digits


def normalize_pincode(value: str | None) -> str | None:
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    if "e+" in raw.lower():
        raise ValueError("Pincode must be entered as digits, not scientific notation")
    digits = _PHONE_RE.sub("", raw)
    if len(digits) != 6 or not digits.isdigit():
        raise ValueError("Pincode must be exactly 6 digits")
    return digits


async def next_doctor_code(db: AsyncSession, company_id: uuid.UUID) -> str:
    rows = list((await db.scalars(select(Doctor.doctor_code).where(Doctor.company_id == company_id, Doctor.is_deleted.is_(False)))).all())
    max_number = 0
    for code in rows:
        if not code:
            continue
        text = str(code).strip().upper()
        if text.startswith("DOC-") and text[4:].isdigit():
            max_number = max(max_number, int(text[4:]))
    return f"DOC-{max_number + 1:06d}"
