from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _auth_headers() -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": "admin@rcpa.local", "password": "admin123"})
    response.raise_for_status()
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_doctor_import_preview_does_not_write_records():
    suffix = uuid4().hex[:6].upper()
    name = f"Preview Doctor {suffix}"
    doctor_code = f"DOC-TST-{suffix}"
    headers = _auth_headers()
    before = client.get(f"/api/doctors?search={name}", headers=headers)
    before.raise_for_status()
    csv_content = f"doctor_code,name,phone,is_active\n{doctor_code},{name},9876543210,true\n"
    preview = client.post("/api/doctors/bulk-import/preview", headers=headers, files={"file": ("doctor_preview.csv", csv_content, "text/csv")})
    preview.raise_for_status()
    payload = preview.json()
    assert payload["created"] == 1
    after = client.get(f"/api/doctors?search={name}", headers=headers)
    after.raise_for_status()
    assert after.json()["total"] == before.json()["total"]


def test_doctor_import_preview_reports_invalid_phone():
    suffix = uuid4().hex[:6].upper()
    headers = _auth_headers()
    csv_content = f"doctor_code,name,phone,is_active\nDOC-TST-{suffix},Broken Doctor,12345,true\n"
    preview = client.post("/api/doctors/bulk-import/preview", headers=headers, files={"file": ("doctor_invalid.csv", csv_content, "text/csv")})
    preview.raise_for_status()
    payload = preview.json()
    assert payload["failed"] >= 1
    assert any("10 digits" in error["message"] for error in payload["errors"])


def test_doctor_import_commit_is_idempotent_by_doctor_code():
    suffix = uuid4().hex[:6].upper()
    name = f"Commit Doctor {suffix}"
    doctor_code = f"DOC-TST-{suffix}"
    headers = _auth_headers()
    csv_content = f"doctor_code,name,phone,is_active\n{doctor_code},{name},9876543210,true\n"

    first = client.post("/api/doctors/bulk-import/commit", headers=headers, files={"file": ("doctor_commit.csv", csv_content, "text/csv")})
    first.raise_for_status()
    assert first.json()["created"] == 1

    second = client.post("/api/doctors/bulk-import/commit", headers=headers, files={"file": ("doctor_commit.csv", csv_content, "text/csv")})
    second.raise_for_status()
    assert second.json()["updated"] == 1

    listing = client.get(f"/api/doctors?search={name}", headers=headers)
    listing.raise_for_status()
    assert listing.json()["total"] == 1
