from app.services.master_upsert_service import normalize_name


def test_duplicate_detection_normalizes_names():
    assert normalize_name("  Apollo   Pharmacy  ") == "apollo pharmacy"
    assert normalize_name("APOLLO PHARMACY") == "apollo pharmacy"
