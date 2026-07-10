from pydantic import ValidationError

from app.schemas.master import DoctorCreate
from app.services.master_csv_service import MASTER_SAMPLE_SPECS, normalize_indian_phone, sample_csv_response


def test_doctor_sample_csv_headers_match_phase_b_contract():
    response = sample_csv_response("doctors")
    content = response.body.decode("utf-8-sig")
    expected_header = "doctor_code,name,phone,alternate_phone,email,registration_number,degree,speciality,hospital,clinic,address,area,city,district,state,pincode,is_active"
    assert expected_header in content.splitlines()[0]


def test_sample_csv_specs_exist_for_all_master_tabs():
    for key in ["products", "retailers", "competitors", "doctors", "hospitals", "territories", "specialities", "degrees", "companies", "roles"]:
        assert key in MASTER_SAMPLE_SPECS


def test_doctor_phone_normalization_supports_plus_91():
    assert normalize_indian_phone("+91 98765 43210") == "9876543210"


def test_doctor_schema_normalizes_code_and_phone():
    doctor = DoctorCreate(name="Dr Smoke", doctor_code=" doc-0007 ", phone="+91 98765 43210")
    assert doctor.doctor_code == "DOC-0007"
    assert doctor.phone == "9876543210"


def test_doctor_schema_rejects_invalid_phone():
    try:
        DoctorCreate(name="Dr Broken", phone="12345")
    except ValidationError as exc:
        assert "Phone number must contain exactly 10 digits" in str(exc)
    else:
        raise AssertionError("Expected ValidationError for invalid phone")
