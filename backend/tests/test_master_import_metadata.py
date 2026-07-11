from app.services.master_csv_service import MASTER_IMPORT_METADATA, MASTER_SAMPLE_SPECS, import_metadata_payload


def test_import_metadata_exists_for_all_master_tabs():
    for key in ["products", "retailers", "competitors", "doctors", "hospitals", "territories", "specialities", "degrees", "companies", "roles"]:
        assert key in MASTER_IMPORT_METADATA


def test_doctor_import_metadata_matches_sample_headers():
    metadata = import_metadata_payload("doctors")
    assert metadata["display_name"] == "Doctor"
    assert metadata["sample_filename"] == "doctor_master_sample.csv"
    assert metadata["accepted_headers"] == MASTER_SAMPLE_SPECS["doctors"]["headers"]
    assert "doctor_code" in metadata["unique_fields"]
    assert "degree" in metadata["relation_fields"]
    assert any("Phone must contain 10 digits" in rule for rule in metadata["validation_rules"])
