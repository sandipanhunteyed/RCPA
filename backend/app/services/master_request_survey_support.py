import uuid
from typing import Any

from app.models.master import Competitor, Doctor, Hospital, Retailer, Territory
from app.models.master_request import MasterRequestStatus, MasterRequestType
from app.models.survey import OptionsSource, SurveyTemplateField

PENDING_MASTER_REQUEST_STATUSES = {MasterRequestStatus.SUBMITTED.value, MasterRequestStatus.UNDER_REVIEW.value}
SURVEY_REQUEST_LINK_TYPES = {"temporary_reference", "rejected_reference", "resolved_to_official", "merged_to_existing"}

MASTER_TYPE_BY_SOURCE: dict[str, MasterRequestType] = {
    OptionsSource.DOCTOR_MASTER.value: MasterRequestType.DOCTOR,
    OptionsSource.RETAILER_MASTER.value: MasterRequestType.RETAILER,
    OptionsSource.HOSPITAL_MASTER.value: MasterRequestType.HOSPITAL,
    OptionsSource.COMPETITOR_MASTER.value: MasterRequestType.COMPETITOR,
    OptionsSource.TERRITORY_MASTER.value: MasterRequestType.TERRITORY,
}

FK_ATTR_BY_MASTER_TYPE: dict[MasterRequestType, str] = {
    MasterRequestType.DOCTOR: "doctor_id",
    MasterRequestType.RETAILER: "retailer_id",
    MasterRequestType.HOSPITAL: "hospital_id",
    MasterRequestType.TERRITORY: "territory_id",
}

OFFICIAL_MODEL_BY_MASTER_TYPE = {
    MasterRequestType.DOCTOR: Doctor,
    MasterRequestType.RETAILER: Retailer,
    MasterRequestType.HOSPITAL: Hospital,
    MasterRequestType.COMPETITOR: Competitor,
    MasterRequestType.TERRITORY: Territory,
}


def survey_field_master_type(field: SurveyTemplateField) -> MasterRequestType | None:
    if field.auto_master_mapping == "doctor.name" or field.field_key in {"new_dr_name", "doctor_name"}:
        return MasterRequestType.DOCTOR
    source = field.options_source.value if hasattr(field.options_source, "value") else str(field.options_source or "")
    return MASTER_TYPE_BY_SOURCE.get(source)


def infer_master_type_from_field_key(field_key: str) -> MasterRequestType | None:
    key = (field_key or "").strip().lower()
    if key in {"new_dr_name", "doctor_name", "doctor_code", "doctor_phone"} or key.startswith("doctor"):
        return MasterRequestType.DOCTOR
    if key in {"retail_name", "retailer_name", "retail_contact_no", "retailer_phone"} or key.startswith("retail"):
        return MasterRequestType.RETAILER
    if key in {"hospital_clinic_name", "hospital_name", "clinic_name"} or key.startswith("hospital"):
        return MasterRequestType.HOSPITAL
    if key.startswith("competitor"):
        return MasterRequestType.COMPETITOR
    if key in {"area", "territory", "territory_name"} or key.startswith("territory"):
        return MasterRequestType.TERRITORY
    return None


def master_reference_payload(value: Any, expected_type: MasterRequestType | None = None) -> dict[str, Any] | None:
    if not isinstance(value, dict):
        return None
    source = str(value.get("source") or "").strip()
    if source not in {"official_master", "master_request"}:
        return None
    master_type_raw = str(value.get("master_type") or "").strip().lower()
    master_type = None
    if master_type_raw:
        try:
            master_type = MasterRequestType(master_type_raw)
        except ValueError:
            master_type = None
    master_type = master_type or expected_type
    if expected_type and master_type != expected_type:
        return None
    return {
        "source": source,
        "master_type": master_type.value if master_type else None,
        "official_master_id": str(value.get("official_master_id") or "").strip() or None,
        "request_id": str(value.get("request_id") or "").strip() or None,
        "display_value": str(value.get("display_value") or "").strip() or None,
        "request_status": str(value.get("request_status") or "").strip() or None,
    }


def build_master_reference_value(
    *,
    master_type: MasterRequestType,
    source: str,
    display_value: str | None,
    official_master_id: uuid.UUID | str | None = None,
    request_id: uuid.UUID | str | None = None,
    request_status: str | None = None,
) -> dict[str, Any]:
    return {
        "source": source,
        "master_type": master_type.value,
        "official_master_id": str(official_master_id) if official_master_id else None,
        "request_id": str(request_id) if request_id else None,
        "display_value": display_value,
        "request_status": request_status,
    }


def master_display_value(master_type: MasterRequestType, row: Any) -> str:
    if master_type == MasterRequestType.TERRITORY:
        return str(getattr(row, "name", None) or getattr(row, "area", None) or getattr(row, "pincode", None) or row.id)
    return str(getattr(row, "name", None) or getattr(row, "requested_name", None) or row.id)
