from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.master import Doctor
from app.models.user import Company, Role, RoleCode, User

client = TestClient(app)


def _login(email: str = "admin@rcpa.local", password: str = "admin123") -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _db_run(coro):
    return asyncio.run(coro)


async def _admin_user() -> User:
    async for db in get_db():
        user = await db.scalar(select(User).where(User.email == "admin@rcpa.local", User.is_deleted.is_(False)))
        assert user is not None
        return user
    raise AssertionError("Database session unavailable")


async def _seed_doctor(company_id) -> str:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        doctor = Doctor(company_id=company_id, doctor_code=f"DOC-{suffix}", name=f"Dr Practice {suffix}", normalized_name=f"dr practice {suffix}".lower())
        db.add(doctor)
        await db.commit()
        await db.refresh(doctor)
        return str(doctor.id)
    raise AssertionError("Database session unavailable")


async def _seed_foreign_doctor() -> str:
    """A doctor that belongs to a different company entirely, to prove tenant isolation."""
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        other_company = Company(name=f"Other Co {suffix}", code=f"OTH{suffix}")
        db.add(other_company)
        await db.flush()
        doctor = Doctor(company_id=other_company.id, doctor_code=f"FOR-{suffix}", name=f"Dr Foreign {suffix}", normalized_name=f"dr foreign {suffix}".lower())
        db.add(doctor)
        await db.commit()
        await db.refresh(doctor)
        return str(doctor.id)
    raise AssertionError("Database session unavailable")


async def _create_field_staff_user(company_id) -> dict[str, str]:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.FIELD_STAFF.value))
        assert role is not None
        suffix = uuid4().hex[:8].upper()
        email = f"fieldstaff-{suffix.lower()}@example.com"
        db.add(User(company_id=company_id, role_id=role.id, name=f"Field Staff {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123")))
        await db.commit()
        return {"email": email, "password": "secret123"}
    raise AssertionError("Database session unavailable")


def _create_location(headers: dict[str, str], doctor_id: str, **overrides) -> dict:
    payload = {
        "doctor_id": doctor_id,
        "location_type": "clinic",
        "clinic_name": f"Clinic {uuid4().hex[:6].upper()}",
        "city": "Patna",
        "is_active": True,
    }
    payload.update(overrides)
    return client.post("/api/doctor-practice-locations", headers=headers, json=payload)


def _create_schedule(headers: dict[str, str], practice_location_id: str, **overrides) -> dict:
    payload = {
        "practice_location_id": practice_location_id,
        "day_of_week": 1,
        "start_time": "09:00:00",
        "end_time": "13:00:00",
        "frequency": "weekly",
    }
    payload.update(overrides)
    return client.post("/api/doctor-practice-schedules", headers=headers, json=payload)


def test_doctor_can_have_unlimited_practice_locations():
    headers = _login()
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))

    created_ids = []
    for location_type, clinic_name in [("clinic", "Morning Clinic"), ("personal_chamber", "Home Chamber"), ("diagnostic_centre", "City Diagnostics")]:
        response = _create_location(headers, doctor_id, location_type=location_type, clinic_name=clinic_name)
        response.raise_for_status()
        body = response.json()
        assert body["doctor_id"] == doctor_id
        assert body["company_id"] == str(admin.company_id)
        created_ids.append(body["id"])

    listing = client.get(f"/api/doctor-practice-locations/by-doctor/{doctor_id}", headers=headers)
    listing.raise_for_status()
    items = listing.json()["items"]
    returned_ids = {item["id"] for item in items}
    assert set(created_ids) <= returned_ids
    assert len(items) >= 3


def test_practice_location_rejects_unknown_doctor():
    headers = _login()
    response = _create_location(headers, str(uuid4()))
    assert response.status_code == 404


def test_practice_location_rejects_doctor_from_another_company():
    headers = _login()
    foreign_doctor_id = _db_run(_seed_foreign_doctor())
    response = _create_location(headers, foreign_doctor_id)
    assert response.status_code == 404


def test_duplicate_practice_location_is_rejected():
    headers = _login()
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))

    first = _create_location(headers, doctor_id, location_type="clinic", clinic_name="Same Clinic")
    first.raise_for_status()

    duplicate = _create_location(headers, doctor_id, location_type="clinic", clinic_name="Same Clinic")
    assert duplicate.status_code == 409


def test_hospital_location_requires_hospital_id():
    headers = _login()
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))
    response = _create_location(headers, doctor_id, location_type="hospital", hospital_id=None)
    assert response.status_code == 422


def test_practice_location_can_have_unlimited_schedules():
    headers = _login()
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))
    location = _create_location(headers, doctor_id)
    location.raise_for_status()
    location_id = location.json()["id"]

    created = []
    for day in (0, 1, 2, 3):
        response = _create_schedule(headers, location_id, day_of_week=day)
        response.raise_for_status()
        created.append(response.json()["id"])

    listing = client.get(f"/api/doctor-practice-schedules/by-location/{location_id}", headers=headers)
    listing.raise_for_status()
    items = listing.json()["items"]
    returned_ids = {item["id"] for item in items}
    assert set(created) <= returned_ids
    assert len(items) >= 4

    location_detail = client.get(f"/api/doctor-practice-locations/{location_id}", headers=headers)
    location_detail.raise_for_status()
    assert len(location_detail.json()["schedules"]) >= 4


def test_schedule_rejects_end_time_before_start_time():
    headers = _login()
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))
    location = _create_location(headers, doctor_id)
    location.raise_for_status()
    response = _create_schedule(headers, location.json()["id"], start_time="14:00:00", end_time="09:00:00")
    assert response.status_code == 422


def test_schedule_rejects_unknown_practice_location():
    headers = _login()
    response = _create_schedule(headers, str(uuid4()))
    assert response.status_code == 404


def test_duplicate_schedule_is_rejected():
    headers = _login()
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))
    location = _create_location(headers, doctor_id)
    location.raise_for_status()
    location_id = location.json()["id"]

    first = _create_schedule(headers, location_id, day_of_week=2, start_time="10:00:00", end_time="12:00:00")
    first.raise_for_status()
    duplicate = _create_schedule(headers, location_id, day_of_week=2, start_time="10:00:00", end_time="12:00:00")
    assert duplicate.status_code == 409


def test_field_staff_cannot_create_practice_location():
    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))
    credentials = _db_run(_create_field_staff_user(admin.company_id))
    field_headers = _login(credentials["email"], credentials["password"])
    response = _create_location(field_headers, doctor_id)
    assert response.status_code == 403


def test_existing_doctor_api_still_works():
    headers = _login()
    listing = client.get("/api/doctors?size=5", headers=headers)
    listing.raise_for_status()
    body = listing.json()
    assert "items" in body and "total" in body

    admin = _db_run(_admin_user())
    doctor_id = _db_run(_seed_doctor(admin.company_id))
    detail = client.get(f"/api/doctors/{doctor_id}", headers=headers)
    detail.raise_for_status()
    assert detail.json()["id"] == doctor_id
