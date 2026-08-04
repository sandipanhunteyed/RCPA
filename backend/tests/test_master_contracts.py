from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _admin_headers() -> dict[str, str]:
    return _login("admin@rcpa.local", "admin123")


def _territory(headers) -> str:
    suffix = uuid4().hex[:8]
    response = client.post("/api/territories", headers=headers, json={"name": f"Contract Test Territory {suffix}", "area": f"Area {suffix}"})
    response.raise_for_status()
    return response.json()["id"]


def _beat(headers, territory_id: str) -> str:
    suffix = uuid4().hex[:8]
    response = client.post("/api/beats", headers=headers, json={"name": f"Contract Test Beat {suffix}", "territory_id": territory_id})
    response.raise_for_status()
    return response.json()["id"]


def test_company_persists_previously_dropped_contact_fields():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    payload = {
        "name": f"Contract Test Company {suffix}", "code": f"CTC{suffix.upper()}", "phone": "9876543210",
        "email": f"company-{suffix}@example.com", "address": "123 Test Street", "gst": "10ABCDE1234F1Z5",
        "pan": "ABCDE1234F", "website": "https://example.com",
    }
    created = client.post("/api/companies", headers=headers, json=payload)
    created.raise_for_status()
    body = created.json()
    for key in ("phone", "email", "address", "gst", "pan", "website"):
        assert body[key] == payload[key], f"{key} was silently dropped on create"

    fetched = client.get(f"/api/companies/{body['id']}", headers=headers)
    fetched.raise_for_status()
    for key in ("phone", "email", "address", "gst", "pan", "website"):
        assert fetched.json()[key] == payload[key], f"{key} was not persisted"


def test_region_exposes_zone_id_end_to_end():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    zone = client.post("/api/zones", headers=headers, json={"name": f"Contract Test Zone {suffix}"})
    zone.raise_for_status()
    zone_id = zone.json()["id"]

    region = client.post("/api/regions", headers=headers, json={"name": f"Contract Test Region {suffix}", "zone_id": zone_id})
    region.raise_for_status()
    body = region.json()
    assert body["zone_id"] == zone_id, "Region.zone_id was not settable via the API"

    fetched = client.get(f"/api/regions/{body['id']}", headers=headers)
    fetched.raise_for_status()
    assert fetched.json()["zone_id"] == zone_id, "Region.zone_id did not round-trip on read"


def test_speciality_schema_no_longer_advertises_degree_only_short_name():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    response = client.post("/api/specialities", headers=headers, json={"name": f"Contract Test Speciality {suffix}", "code": f"SPC{suffix}"})
    response.raise_for_status()
    assert "short_name" not in response.json()


def test_degree_still_supports_short_name():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    response = client.post("/api/degrees", headers=headers, json={"name": f"Contract Test Degree {suffix}", "short_name": "CTD"})
    response.raise_for_status()
    assert response.json()["short_name"] == "CTD"


def test_product_exposes_new_pharma_catalogue_fields():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    payload = {
        "name": f"Contract Test Product {suffix}", "sku": f"CTP-{suffix}", "composition": "Test Molecule 500mg",
        "dosage_form": "Tablet", "unit_of_measure": "Strip of 10", "hsn_code": "3004", "marketing_status": "active",
    }
    created = client.post("/api/products", headers=headers, json=payload)
    created.raise_for_status()
    body = created.json()
    for key in ("composition", "dosage_form", "unit_of_measure", "hsn_code", "marketing_status"):
        assert body[key] == payload[key]
    assert "current_price_effective_from" in body
    assert "manufacturer_name" in body


def test_retailer_beat_and_retailer_type_are_settable():
    headers = _admin_headers()
    territory_id = _territory(headers)
    beat_id = _beat(headers, territory_id)
    suffix = uuid4().hex[:8]
    payload = {"name": f"Contract Test Retailer {suffix}", "territory_id": territory_id, "beat_id": beat_id, "retailer_type": "Pharmacy"}
    created = client.post("/api/retailers", headers=headers, json=payload)
    created.raise_for_status()
    body = created.json()
    assert body["beat_id"] == beat_id
    assert body["retailer_type"] == "Pharmacy"


def test_hospital_beat_is_settable():
    headers = _admin_headers()
    territory_id = _territory(headers)
    beat_id = _beat(headers, territory_id)
    suffix = uuid4().hex[:8]
    created = client.post("/api/hospitals", headers=headers, json={"name": f"Contract Test Hospital {suffix}", "territory_id": territory_id, "beat_id": beat_id})
    created.raise_for_status()
    assert created.json()["beat_id"] == beat_id


def test_holiday_dedup_matches_by_name_and_date_not_name_alone():
    headers = _admin_headers()
    name = f"Contract Test Diwali {uuid4().hex[:8]}"
    first = client.post("/api/holidays", headers=headers, json={"name": name, "holiday_date": "2026-11-08", "is_optional": False})
    first.raise_for_status()
    second = client.post("/api/holidays", headers=headers, json={"name": name, "holiday_date": "2027-10-29", "is_optional": True})
    second.raise_for_status()
    assert first.json()["id"] != second.json()["id"], "Two different years' holidays with the same name must not collapse into one record"
    assert second.json()["territory_id"] is None


def test_leave_type_is_paid_round_trips():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    created = client.post("/api/leave-types", headers=headers, json={"name": f"Contract Test Unpaid Leave {suffix}", "is_paid": False, "annual_quota_days": 5})
    created.raise_for_status()
    assert created.json()["is_paid"] is False


def test_soft_deleted_record_hidden_by_default_and_restorable():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    created = client.post("/api/specialities", headers=headers, json={"name": f"Contract Test Restore Speciality {suffix}"})
    created.raise_for_status()
    item_id = created.json()["id"]

    client.delete(f"/api/specialities/{item_id}", headers=headers).raise_for_status()

    default_list = client.get("/api/specialities", headers=headers, params={"search": suffix}).json()
    assert not any(item["id"] == item_id for item in default_list["items"]), "Deleted record leaked into the default list"

    deleted_list = client.get("/api/specialities", headers=headers, params={"search": suffix, "is_deleted": "true"}).json()
    assert any(item["id"] == item_id for item in deleted_list["items"]), "is_deleted=true filter did not surface the deleted record"

    restored = client.post(f"/api/specialities/{item_id}/restore", headers=headers)
    restored.raise_for_status()
    assert restored.json()["is_active"] is True

    default_list_after = client.get("/api/specialities", headers=headers, params={"search": suffix}).json()
    assert any(item["id"] == item_id for item in default_list_after["items"]), "Restored record did not reappear in the default list"


def test_merge_deactivates_source_and_keeps_target():
    headers = _admin_headers()
    suffix = uuid4().hex[:8]
    source = client.post("/api/degrees", headers=headers, json={"name": f"Contract Test Merge Source {suffix}"})
    source.raise_for_status()
    target = client.post("/api/degrees", headers=headers, json={"name": f"Contract Test Merge Target {suffix}"})
    target.raise_for_status()
    source_id, target_id = source.json()["id"], target.json()["id"]

    merged = client.post(f"/api/degrees/{source_id}/merge/{target_id}", headers=headers)
    merged.raise_for_status()
    assert merged.json() == {"ok": True}

    default_list = client.get("/api/degrees", headers=headers, params={"search": suffix}).json()
    remaining_ids = {item["id"] for item in default_list["items"]}
    assert source_id not in remaining_ids, "Merged source should be deactivated, not left visible"
    assert target_id in remaining_ids
