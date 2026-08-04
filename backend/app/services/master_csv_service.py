import csv
import re
import uuid
from copy import deepcopy
from io import StringIO
from typing import Any

from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Doctor

MASTER_IMPORT_METADATA: dict[str, dict[str, Any]] = {
    "products": {
        "master_key": "products",
        "display_name": "Product",
        "sample_filename": "product_master_sample.csv",
        "accepted_headers": ["name", "sku", "brand", "category", "pack", "strength", "description", "is_active"],
        "required_headers": ["name", "sku"],
        "optional_headers": ["brand", "category", "pack", "strength", "description", "is_active"],
        "unique_fields": ["sku"],
        "relation_fields": [],
        "validation_rules": [
            "Name and SKU are required for each product row.",
            "SKU must be unique within the company.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing products are matched by SKU first, then exact name.",
            "Re-importing the same SKU updates the existing product instead of creating a duplicate.",
            "Unknown headers are rejected during preview.",
        ],
        "example_notes": ["Keep SKU stable for idempotent re-imports."],
        "example_row": ["Absolvit LC", "ABSOLVIT-LC", "Example Brand", "Liver Care", "10x10", "500 mg", "Sample product", "true"],
    },
    "retailers": {
        "master_key": "retailers",
        "display_name": "Retailer",
        "sample_filename": "retailer_master_sample.csv",
        "accepted_headers": ["retailer_code", "name", "contact_person", "phone", "email", "address", "territory_code", "area", "city", "district", "state", "pincode", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["retailer_code", "contact_person", "phone", "email", "address", "area", "city", "district", "state", "pincode", "is_active"],
        "unique_fields": ["retailer_code"],
        "relation_fields": ["territory_code"],
        "validation_rules": [
            "Phone must contain 10 digits or a valid +91 number when supplied.",
            "Pincode must contain exactly 6 digits when supplied.",
            "Email must be valid when supplied.",
        ],
        "import_behavior": [
            "Existing retailers are matched by retailer_code first, then exact name.",
            "Area values should match an existing territory code or exact normalized area name.",
            "Re-importing the same retailer_code updates the existing retailer record.",
        ],
        "example_notes": ["Territory code is recommended so survey dropdowns can auto-fill location context.", "Legacy files using area continue to work during compatibility mode."],
        "example_row": ["RET-0001", "Sample Retailer", "Rahul Kumar", "9876543210", "retailer@example.com", "Main Road", "KOL-NORTH-RGK", "Kankarbagh", "Patna", "Patna", "Bihar", "800020", "true"],
    },
    "competitors": {
        "master_key": "competitors",
        "display_name": "Competitor",
        "sample_filename": "competitor_master_sample.csv",
        "accepted_headers": ["competitor_code", "name", "competitor_name", "company_code", "company", "brand", "product_code", "product", "pack", "strength", "category", "mrp", "ptr", "pts", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["competitor_code", "competitor_name", "company_code", "company", "brand", "product_code", "product", "pack", "strength", "category", "mrp", "ptr", "pts", "is_active"],
        "unique_fields": ["competitor_code"],
        "relation_fields": ["company_code", "product_code"],
        "validation_rules": [
            "MRP, PTR, and PTS must be numeric when supplied.",
            "Product must resolve to an existing product by SKU or exact normalized name.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing competitors are matched by competitor_code first, then exact name.",
            "Ambiguous product matches must raise a row-level error.",
            "Re-importing the same competitor_code updates the existing competitor record.",
        ],
        "example_notes": ["Use company_code and product_code for the safest linked import.", "Legacy files using company or product names continue to work where the match is unambiguous."],
        "example_row": ["COMP-0001", "Competitor A", "Competitor A", "COMP001", "Sample Pharma", "Example Brand", "ABSOLVIT-LC", "Absolvit LC", "10x10", "500 mg", "Liver Care", "250.00", "210.00", "195.00", "true"],
    },
    "doctors": {
        "master_key": "doctors",
        "display_name": "Doctor",
        "sample_filename": "doctor_master_sample.csv",
        "accepted_headers": ["doctor_code", "name", "phone", "alternate_phone", "email", "registration_number", "degree", "speciality", "hospital", "clinic", "address", "area", "city", "district", "state", "pincode", "is_active"],
        "compatibility_headers": ["degree_code", "speciality_code", "hospital_code", "territory_code", "territory", "territory_id"],
        "required_headers": ["name"],
        "optional_headers": ["doctor_code", "phone", "alternate_phone", "email", "registration_number", "degree", "speciality", "hospital", "clinic", "address", "area", "city", "district", "state", "pincode", "is_active"],
        "unique_fields": ["doctor_code", "registration_number"],
        "relation_fields": ["degree", "speciality", "hospital", "area"],
        "validation_rules": [
            "Phone must contain 10 digits or a valid +91 number.",
            "Pincode must contain exactly 6 digits.",
            "Email must be valid when provided.",
            "Doctor code must be unique within the company.",
        ],
        "import_behavior": [
            "Existing records are matched by doctor_code first.",
            "If doctor_code is empty, the system may generate one during commit.",
            "Related masters are resolved by code first, then normalized exact name.",
            "Ambiguous relations must produce a row-level error.",
        ],
        "example_notes": ["Provide doctor_code for the safest re-import experience.", "Code-based relation columns such as degree_code, speciality_code, hospital_code and territory_code are also accepted during preview and commit.", "Legacy files using exact master names continue to work as a fallback."],
        "example_row": ["DOC-0001", "Dr Sample Kumar", "9876543210", "9123456789", "doctor@example.com", "MCI-123456", "MD", "Cardiology", "Sample Hospital", "Sample Clinic", "Main Road", "Kankarbagh", "Patna", "Patna", "Bihar", "800020", "true"],
    },
    "hospitals": {
        "master_key": "hospitals",
        "display_name": "Hospital / Clinic",
        "sample_filename": "hospital_master_sample.csv",
        "accepted_headers": ["hospital_code", "name", "hospital_name", "hospital_type", "type", "ownership", "territory_code", "area", "address", "phone", "alternate_phone", "email", "departments", "city", "district", "state", "pincode", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["hospital_code", "hospital_name", "hospital_type", "type", "ownership", "territory_code", "area", "address", "phone", "alternate_phone", "email", "departments", "city", "district", "state", "pincode", "is_active"],
        "unique_fields": ["hospital_code"],
        "relation_fields": ["territory_code"],
        "validation_rules": [
            "Phone must contain 10 digits or a valid +91 number when supplied.",
            "Pincode must contain exactly 6 digits when supplied.",
            "Type should be a meaningful business label such as Hospital or Clinic.",
        ],
        "import_behavior": [
            "Existing hospitals are matched by hospital_code first, then exact name.",
            "Area values should resolve to an existing territory.",
            "Re-importing the same hospital_code updates the existing hospital record.",
        ],
        "example_notes": ["Territory code is recommended for survey auto-fill and doctor linkage.", "Legacy files using area continue to work during compatibility mode."],
        "example_row": ["HOSP-0001", "Sample Hospital", "Sample Hospital", "Hospital", "Hospital", "Private", "KOL-NORTH-RGK", "Kankarbagh", "Main Road", "9876543210", "9123456789", "hospital@example.com", "Cardiology, General Medicine", "Patna", "Patna", "Bihar", "800020", "true"],
    },
    "territories": {
        "master_key": "territories",
        "display_name": "Area / Territory",
        "sample_filename": "territory_master_sample.csv",
        "accepted_headers": ["territory_name", "area", "pincode", "beat", "city", "district", "state", "zone_code", "zone", "region_code", "region", "is_active"],
        "required_headers": ["territory_name"],
        "optional_headers": ["area", "pincode", "beat", "city", "district", "state", "zone_code", "zone", "region_code", "region", "is_active"],
        "unique_fields": ["territory_name", "area", "pincode"],
        "relation_fields": [],
        "validation_rules": [
            "Pincode must contain exactly 6 digits when supplied.",
            "Alphabetic characters are not allowed in pincode.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing territories are matched by exact normalized area name and pincode where available.",
            "Duplicate area and pincode combinations are updated, not duplicated.",
            "Rows with conflicting duplicate keys are surfaced during preview.",
        ],
        "example_notes": ["Use the same area spelling that field staff expect in survey dropdowns."],
        "example_row": ["Patna Central", "Kankarbagh", "800020", "Beat 1", "Patna", "Patna", "Bihar", "EAST", "East Zone", "BIHAR", "Bihar Region", "true"],
    },
    "specialities": {
        "master_key": "specialities",
        "display_name": "Speciality",
        "sample_filename": "speciality_master_sample.csv",
        "accepted_headers": ["code", "name", "description", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "description", "is_active"],
        "unique_fields": ["code"],
        "relation_fields": [],
        "validation_rules": [
            "Code must be unique when supplied.",
            "Name should remain stable for doctor auto-fill and import matching.",
        ],
        "import_behavior": [
            "Existing specialities are matched by code first, then exact name.",
            "Normalized duplicate names update the existing row instead of creating another speciality.",
        ],
        "example_notes": ["Keep speciality names human-readable because they appear in survey forms."],
        "example_row": ["SPEC-CARD", "Cardiology", "Heart and cardiovascular speciality", "true"],
    },
    "degrees": {
        "master_key": "degrees",
        "display_name": "Degree",
        "sample_filename": "degree_master_sample.csv",
        "accepted_headers": ["code", "name", "short_name", "description", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "short_name", "description", "is_active"],
        "unique_fields": ["code"],
        "relation_fields": [],
        "validation_rules": [
            "Code must be unique when supplied.",
            "short_name is optional but recommended for concise doctor display.",
        ],
        "import_behavior": [
            "Existing degrees are matched by code first, then exact name.",
            "Re-importing the same code updates the existing degree.",
        ],
        "example_notes": ["Use short_name for labels like MBBS or MD."],
        "example_row": ["DEG-MD", "Doctor of Medicine", "MD", "Postgraduate medical degree", "true"],
    },
    "companies": {
        "master_key": "companies",
        "display_name": "Company",
        "sample_filename": "company_master_sample.csv",
        "accepted_headers": ["code", "name", "phone", "email", "address", "gst", "pan", "website", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "phone", "email", "address", "gst", "pan", "website", "is_active"],
        "unique_fields": ["code"],
        "relation_fields": [],
        "validation_rules": [
            "Company code must be unique when supplied.",
            "Email must be valid when provided.",
            "GST and PAN should follow business registration formats when provided.",
        ],
        "import_behavior": [
            "Existing companies are matched by code first, then exact name.",
            "Re-importing the same company code updates the existing company.",
        ],
        "example_notes": ["Only admins should import company records."],
        "example_row": ["COMP001", "Sample Pharma Pvt Ltd", "9876543210", "info@example.com", "Patna Bihar", "10ABCDE1234F1Z5", "ABCDE1234F", "https://example.com", "true"],
    },
    "roles": {
        "master_key": "roles",
        "display_name": "Role",
        "sample_filename": "role_master_sample.csv",
        "accepted_headers": ["name", "code", "description", "is_active"],
        "required_headers": ["name", "code"],
        "optional_headers": ["description", "is_active"],
        "unique_fields": ["code"],
        "relation_fields": [],
        "validation_rules": [
            "Role code must be unique.",
            "Changing role names does not automatically change permissions.",
        ],
        "import_behavior": [
            "Existing roles are matched by code first, then exact name.",
            "Role imports should be used carefully because permission mapping is managed separately.",
        ],
        "example_notes": ["Use role imports mainly for initial setup, not day-to-day edits."],
        "example_row": ["Field Staff/MR", "field_staff", "Default field force role", "true"],
    },
    "employees": {
        "master_key": "employees",
        "display_name": "Employee",
        "sample_filename": "employee_master_sample.csv",
        "accepted_headers": ["employee_code", "name", "email", "phone", "role_code", "designation_code", "division_code", "manager_employee_code", "territory_code", "work_type", "joining_date", "employment_status", "account_status"],
        "required_headers": ["employee_code", "name", "email", "role_code"],
        "optional_headers": ["phone", "designation_code", "division_code", "manager_employee_code", "territory_code", "work_type", "joining_date", "employment_status", "account_status"],
        "unique_fields": ["employee_code", "email"],
        "relation_fields": ["role_code", "designation_code", "division_code", "manager_employee_code", "territory_code"],
        "validation_rules": [
            "Employee code must be unique within the company.",
            "Email must be unique and valid.",
            "Phone must contain 10 digits or a valid +91 number when supplied.",
            "Joining date must be in YYYY-MM-DD or DD-MM-YYYY format when supplied.",
            "Manager, territory, designation, division, and role must resolve to existing active records.",
        ],
        "import_behavior": [
            "Existing employees are matched by employee_code first, then email.",
            "Preview never writes to the database.",
            "Commit revalidates the uploaded file and preview token before creating or updating users.",
            "New employee accounts receive a secure temporary password generated during commit.",
        ],
        "example_notes": ["Use stable employee codes for idempotent imports.", "territory_code resolves against the current Territory name or area in W1.", "Do not include passwords in import files."],
        "example_row": ["EMP-0001", "Amit Kumar", "amit.kumar@example.com", "9876543210", "field_staff", "MR", "PHARMA", "MGR-0001", "Patna Central", "on_field", "2026-07-01", "active", "active"],
    },
    "divisions": {
        "master_key": "divisions",
        "display_name": "Division",
        "sample_filename": "division_master_sample.csv",
        "accepted_headers": ["name", "code", "description", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "description", "is_active"],
        "unique_fields": ["code", "name"],
        "relation_fields": [],
        "validation_rules": [
            "Division name is required.",
            "Division code must be unique when supplied.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing divisions are matched by code first, then exact name.",
            "Re-importing the same code updates the existing division.",
        ],
        "example_notes": ["Keep division codes stable because employee imports can resolve divisions by code."],
        "example_row": ["Pharma", "PHARMA", "Primary pharma business unit", "true"],
    },
    "designations": {
        "master_key": "designations",
        "display_name": "Designation",
        "sample_filename": "designation_master_sample.csv",
        "accepted_headers": ["name", "code", "description", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "description", "is_active"],
        "unique_fields": ["code", "name"],
        "relation_fields": [],
        "validation_rules": [
            "Designation name is required.",
            "Designation code must be unique when supplied.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing designations are matched by code first, then exact name.",
            "Re-importing the same code updates the existing designation.",
        ],
        "example_notes": ["Use short, stable designation codes such as MR or RBM."],
        "example_row": ["Medical Representative", "MR", "Field representative designation", "true"],
    },
    "zones": {
        "master_key": "zones",
        "display_name": "Zone",
        "sample_filename": "zone_master_sample.csv",
        "accepted_headers": ["name", "code", "description", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "description", "is_active"],
        "unique_fields": ["code", "name"],
        "relation_fields": [],
        "validation_rules": [
            "Zone name is required.",
            "Zone code must be unique when supplied.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing zones are matched by code first, then exact name.",
            "Re-importing the same code updates the existing zone.",
        ],
        "example_notes": ["Zones can later be linked from territories without changing current survey dropdown values."],
        "example_row": ["East Zone", "EAST", "Eastern sales zone", "true"],
    },
    "regions": {
        "master_key": "regions",
        "display_name": "Region",
        "sample_filename": "region_master_sample.csv",
        "accepted_headers": ["name", "code", "description", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "description", "is_active"],
        "unique_fields": ["code", "name"],
        "relation_fields": [],
        "validation_rules": [
            "Region name is required.",
            "Region code must be unique when supplied.",
            "is_active must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing regions are matched by code first, then exact name.",
            "Re-importing the same code updates the existing region.",
        ],
        "example_notes": ["Region imports in W1 do not require a zone mapping column yet."],
        "example_row": ["Bihar Region", "BIHAR", "Regional structure for Bihar", "true"],
    },
    "beats": {
        "master_key": "beats",
        "display_name": "Beat",
        "sample_filename": "beat_master_sample.csv",
        "accepted_headers": ["name", "code", "territory_code", "description", "is_active"],
        "required_headers": ["name", "territory_code"],
        "optional_headers": ["code", "description", "is_active"],
        "unique_fields": ["code", "name"],
        "relation_fields": ["territory_code"],
        "validation_rules": [
            "Beat name is required.",
            "territory_code must resolve to an existing Territory by code or exact name.",
        ],
        "import_behavior": [
            "Existing beats are matched by name within the resolved territory.",
            "Re-importing the same name and territory updates the existing beat.",
        ],
        "example_notes": ["Every Beat must belong to exactly one Territory."],
        "example_row": ["Shyambazar Beat", "SHYAM-01", "Kolkata North", "Core Shyambazar coverage", "true"],
    },
    "doctor_practice_locations": {
        "master_key": "doctor_practice_locations",
        "display_name": "Doctor Practice Location",
        "sample_filename": "doctor_practice_location_sample.csv",
        "accepted_headers": ["doctor_code", "location_type", "clinic_name", "hospital_code", "retailer_code", "territory_code", "address", "city", "district", "state", "pincode", "contact_number", "appointment_required", "consultation_fee", "is_active"],
        "required_headers": ["doctor_code", "location_type"],
        "optional_headers": ["clinic_name", "hospital_code", "retailer_code", "territory_code", "address", "city", "district", "state", "pincode", "contact_number", "appointment_required", "consultation_fee", "is_active"],
        "unique_fields": [],
        "relation_fields": ["doctor_code", "hospital_code", "retailer_code", "territory_code"],
        "validation_rules": [
            "doctor_code must resolve to an existing Doctor.",
            "location_type must be one of hospital, clinic, nursing_home, diagnostic_centre, personal_chamber, retailer_chamber, other.",
            "hospital_code is required when location_type is hospital; retailer_code is required when location_type is retailer_chamber.",
        ],
        "import_behavior": [
            "Existing locations are matched by doctor + location_type + clinic_name (and hospital/retailer where supplied).",
            "Re-importing the same combination updates the existing location.",
        ],
        "example_notes": ["Use the same doctor_code that already exists in the Doctor master."],
        "example_row": ["DOC-0001", "clinic", "City Care Clinic", "", "", "Kolkata North", "45 Shyambazar Road", "Kolkata", "Kolkata", "West Bengal", "700004", "9830000000", "false", "300", "true"],
    },
    "doctor_practice_schedules": {
        "master_key": "doctor_practice_schedules",
        "display_name": "Doctor Practice Schedule",
        "sample_filename": "doctor_practice_schedule_sample.csv",
        "accepted_headers": ["practice_location_id", "day_of_week", "start_time", "end_time", "frequency", "valid_from", "valid_to", "appointment_notes", "is_active"],
        "required_headers": ["practice_location_id", "day_of_week", "start_time", "end_time"],
        "optional_headers": ["frequency", "valid_from", "valid_to", "appointment_notes", "is_active"],
        "unique_fields": [],
        "relation_fields": [],
        "validation_rules": [
            "practice_location_id must be the exact ID of an existing Doctor Practice Location (copy it from that record).",
            "day_of_week is 0 (Monday) through 6 (Sunday).",
            "start_time and end_time use 24-hour HH:MM:SS format, and end_time must be after start_time.",
        ],
        "import_behavior": [
            "Existing schedules are matched by practice_location_id + day_of_week + start_time + end_time.",
            "Re-importing the same combination updates the existing schedule.",
        ],
        "example_notes": ["This master has no human-readable business key yet -- copy the Practice Location's ID from its record before importing schedules for it."],
        "example_row": ["00000000-0000-0000-0000-000000000000", "0", "10:00:00", "12:00:00", "weekly", "", "", "Morning slot", "true"],
    },
    "leave_types": {
        "master_key": "leave_types",
        "display_name": "Leave Type",
        "sample_filename": "leave_type_master_sample.csv",
        "accepted_headers": ["name", "code", "annual_quota_days", "is_paid", "is_active"],
        "required_headers": ["name"],
        "optional_headers": ["code", "annual_quota_days", "is_paid", "is_active"],
        "unique_fields": ["code", "name"],
        "relation_fields": [],
        "validation_rules": [
            "Leave type name is required.",
            "annual_quota_days must be a whole number when supplied.",
            "is_paid must be true or false when supplied.",
        ],
        "import_behavior": [
            "Existing leave types are matched by code first, then exact name.",
            "Re-importing the same code updates the existing leave type.",
        ],
        "example_notes": ["Use short, stable codes such as CL or SL."],
        "example_row": ["Casual Leave", "CL", "12", "true", "true"],
    },
    "holidays": {
        "master_key": "holidays",
        "display_name": "Holiday",
        "sample_filename": "holiday_master_sample.csv",
        "accepted_headers": ["name", "holiday_date", "is_optional", "territory_code", "is_active"],
        "required_headers": ["name", "holiday_date"],
        "optional_headers": ["is_optional", "territory_code", "is_active"],
        "unique_fields": [],
        "relation_fields": ["territory_code"],
        "validation_rules": [
            "holiday_date must be in YYYY-MM-DD format.",
            "Leave territory_code blank for a company-wide holiday.",
        ],
        "import_behavior": [
            "Existing holidays are matched by name + holiday_date together (names like 'Diwali' repeat every year).",
            "Re-importing the same name and date updates the existing holiday.",
        ],
        "example_notes": ["is_optional marks a Restricted Holiday rather than a Mandatory one."],
        "example_row": ["Diwali", "2026-11-08", "false", "", "true"],
    },
}

MASTER_SAMPLE_SPECS: dict[str, dict[str, Any]] = {
    key: {
        "filename": value["sample_filename"],
        "headers": value["accepted_headers"],
        "row": value["example_row"],
    }
    for key, value in MASTER_IMPORT_METADATA.items()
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


def import_metadata_payload(master_key: str) -> dict[str, Any]:
    metadata = MASTER_IMPORT_METADATA.get(master_key)
    if not metadata:
        raise KeyError(master_key)
    payload = deepcopy(metadata)
    payload["sample_headers"] = payload["accepted_headers"]
    return payload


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
