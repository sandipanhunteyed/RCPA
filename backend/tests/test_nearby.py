from __future__ import annotations

import asyncio
from datetime import date, time
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.models.master import Doctor, Retailer, Territory
from app.models.user import Company, Role, RoleCode, User
from app.models.workforce import EmployeeTerritoryAssignment

client = TestClient(app)

# Shyambazar, Kolkata North -- the phase spec's own manual-verification coordinates.
MR_LAT, MR_LON = 22.5958, 88.3697
NEAR_LAT, NEAR_LON = 22.5960, 88.3699  # ~30m away
FAR_LAT, FAR_LON = 22.7000, 88.5000  # >10km away


def _login(email: str, password: str = "secret123") -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _admin_headers() -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": "admin@rcpa.local", "password": "admin123"})
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _db_run(coro):
    return asyncio.run(coro)


async def _admin_user() -> User:
    async for db in get_db():
        user = await db.scalar(select(User).where(User.email == "admin@rcpa.local", User.is_deleted.is_(False)))
        assert user is not None
        return user
    raise AssertionError("no session")


async def _make_territory(company_id, name: str = "Territory") -> Territory:
    async for db in get_db():
        suffix = uuid4().hex[:6].upper()
        territory = Territory(company_id=company_id, name=f"{name} {suffix}", area="Area")
        db.add(territory)
        await db.commit()
        await db.refresh(territory)
        return territory
    raise AssertionError("no session")


async def _make_beat(company_id, territory_id) -> Beat:
    async for db in get_db():
        suffix = uuid4().hex[:6].upper()
        beat = Beat(company_id=company_id, territory_id=territory_id, name=f"Beat {suffix}", code=f"B{suffix}")
        db.add(beat)
        await db.commit()
        await db.refresh(beat)
        return beat
    raise AssertionError("no session")


async def _make_field_staff(company_id, territory_id=None) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.FIELD_STAFF.value))
        assert role is not None
        suffix = uuid4().hex[:8].lower()
        user = User(company_id=company_id, role_id=role.id, territory_id=territory_id, name=f"MR {suffix}", email=f"mr-{suffix}@example.com", phone="9876543210", hashed_password=hash_password("secret123"))
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": user.email}
    raise AssertionError("no session")


async def _make_manager(company_id) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.MANAGER.value))
        assert role is not None
        suffix = uuid4().hex[:8].lower()
        user = User(company_id=company_id, role_id=role.id, name=f"Manager {suffix}", email=f"mgr-{suffix}@example.com", phone="9876543211", hashed_password=hash_password("secret123"))
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": user.email}
    raise AssertionError("no session")


async def _assign_territory(user_id, territory_id) -> None:
    async for db in get_db():
        db.add(EmployeeTerritoryAssignment(company_id=(await db.get(User, user_id)).company_id, user_id=user_id, territory_id=territory_id, is_active=True, is_primary=True))
        await db.commit()
        return
    raise AssertionError("no session")


async def _make_retailer(company_id, territory_id, *, lat: float | None, lon: float | None, beat_id=None, is_active: bool = True, verification_status: str | None = "gps_verified") -> Retailer:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        retailer = Retailer(
            company_id=company_id, name=f"Retailer {suffix}", normalized_name=f"retailer {suffix}".lower(),
            territory_id=territory_id, beat_id=beat_id, is_active=is_active,
            latitude=lat, longitude=lon, location_verification_status=verification_status if lat is not None else None,
        )
        db.add(retailer)
        await db.commit()
        await db.refresh(retailer)
        return retailer
    raise AssertionError("no session")


async def _make_doctor_practice_location(company_id, territory_id, *, lat: float | None, lon: float | None, schedules: list[tuple[int, str, str]] | None = None, verification_status: str | None = "gps_verified") -> DoctorPracticeLocation:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        doctor = Doctor(company_id=company_id, doctor_code=f"DOC-{suffix}", name=f"Dr {suffix}", normalized_name=f"dr {suffix}".lower())
        db.add(doctor)
        await db.flush()
        location = DoctorPracticeLocation(
            company_id=company_id, doctor_id=doctor.id, clinic_name=f"Clinic {suffix}", territory_id=territory_id,
            latitude=lat, longitude=lon, location_verification_status=verification_status if lat is not None else None,
        )
        db.add(location)
        await db.flush()
        for day_of_week, start, end in (schedules or []):
            db.add(DoctorPracticeSchedule(company_id=company_id, practice_location_id=location.id, day_of_week=day_of_week, start_time=time.fromisoformat(start), end_time=time.fromisoformat(end)))
        await db.commit()
        await db.refresh(location)
        return location
    raise AssertionError("no session")


def _nearby(headers, *, lat=MR_LAT, lon=MR_LON, accuracy=10, **extra):
    params = {"latitude": lat, "longitude": lon, "accuracy_meters": accuracy, **extra}
    response = client.get("/api/nearby/recommendations", headers=headers, params=params)
    return response


def test_nearby_returns_a_retailer_within_radius_and_excludes_one_far_away():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    near = _db_run(_make_retailer(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    far = _db_run(_make_retailer(admin.company_id, territory.id, lat=FAR_LAT, lon=FAR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="retailer", radius_meters=1000)
    response.raise_for_status()
    body = response.json()
    ids = {item["entity_id"] for item in body["items"]}
    assert str(near.id) in ids
    assert str(far.id) not in ids


def test_nearby_orders_results_by_distance_ascending():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    closer = _db_run(_make_retailer(admin.company_id, territory.id, lat=22.5959, lon=88.3698))
    farther = _db_run(_make_retailer(admin.company_id, territory.id, lat=22.5985, lon=88.3730))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="retailer", radius_meters=5000)
    response.raise_for_status()
    items = [item for item in response.json()["items"] if item["entity_id"] in {str(closer.id), str(farther.id)}]
    distances = [item["distance_meters"] for item in items]
    assert distances == sorted(distances)


def test_nearby_excludes_inactive_retailers():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    inactive = _db_run(_make_retailer(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON, is_active=False))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="retailer", radius_meters=1000)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(inactive.id) not in ids


def test_nearby_excludes_unverified_retailer_for_field_staff():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    unverified = _db_run(_make_retailer(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON, verification_status="unverified"))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="retailer", radius_meters=1000)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(unverified.id) not in ids


def test_nearby_field_staff_only_sees_own_assigned_territory():
    admin = _db_run(_admin_user())
    own_territory = _db_run(_make_territory(admin.company_id, "Own"))
    other_territory = _db_run(_make_territory(admin.company_id, "Other"))
    in_own = _db_run(_make_retailer(admin.company_id, own_territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    in_other = _db_run(_make_retailer(admin.company_id, other_territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, own_territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="retailer", radius_meters=1000)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(in_own.id) in ids
    assert str(in_other.id) not in ids


def test_nearby_never_returns_another_companys_retailer():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))

    async def _foreign_retailer():
        async for db in get_db():
            other_company = Company(name=f"Other Co {uuid4().hex[:8]}")
            db.add(other_company)
            await db.flush()
            other_territory = Territory(company_id=other_company.id, name="Other Territory", area="Area")
            db.add(other_territory)
            await db.flush()
            retailer = Retailer(company_id=other_company.id, name="Foreign Retailer", normalized_name="foreign retailer", territory_id=other_territory.id, latitude=NEAR_LAT, longitude=NEAR_LON, location_verification_status="gps_verified")
            db.add(retailer)
            await db.commit()
            await db.refresh(retailer)
            return retailer
        raise AssertionError("no session")

    foreign = _db_run(_foreign_retailer())
    headers = _login(mr["email"])
    response = _nearby(headers, entity_type="retailer", radius_meters=1000)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(foreign.id) not in ids


def test_nearby_admin_sees_company_wide_without_a_territory_assignment():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    retailer = _db_run(_make_retailer(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    headers = _admin_headers()

    response = _nearby(headers, entity_type="retailer", radius_meters=1000)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(retailer.id) in ids


def test_nearby_rejects_out_of_range_latitude():
    headers = _admin_headers()
    response = client.get("/api/nearby/recommendations", headers=headers, params={"latitude": 200, "longitude": 88, "accuracy_meters": 10})
    assert response.status_code == 422


def test_nearby_rejects_extremely_poor_accuracy():
    headers = _admin_headers()
    response = client.get("/api/nearby/recommendations", headers=headers, params={"latitude": MR_LAT, "longitude": MR_LON, "accuracy_meters": 5000})
    assert response.status_code == 422


def test_nearby_rejects_radius_above_company_maximum():
    headers = _admin_headers()
    response = client.get("/api/nearby/recommendations", headers=headers, params={"latitude": MR_LAT, "longitude": MR_LON, "accuracy_meters": 10, "radius_meters": 999_999})
    assert response.status_code == 422


def test_nearby_doctor_available_now_outranks_unavailable_location_at_similar_distance():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    today_weekday = date.today().weekday()
    available = _db_run(_make_doctor_practice_location(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON, schedules=[(today_weekday, "00:00", "23:59")]))
    unavailable = _db_run(_make_doctor_practice_location(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="doctor", radius_meters=1000)
    response.raise_for_status()
    items = response.json()["items"]
    ranked_ids = [item["entity_id"] for item in items]
    assert ranked_ids.index(str(available.id)) < ranked_ids.index(str(unavailable.id))
    available_item = next(item for item in items if item["entity_id"] == str(available.id))
    assert available_item["available_now"] is True
    unavailable_item = next(item for item in items if item["entity_id"] == str(unavailable.id))
    assert unavailable_item["available_now"] is False
    assert unavailable_item["next_schedule_text"] == "Schedule not configured"


def test_nearby_available_now_only_filters_out_unscheduled_locations():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    unavailable = _db_run(_make_doctor_practice_location(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="doctor", radius_meters=1000, available_now_only=True)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(unavailable.id) not in ids


def test_nearby_two_locations_for_same_doctor_are_both_returned_separately():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    location_a = _db_run(_make_doctor_practice_location(admin.company_id, territory.id, lat=NEAR_LAT, lon=NEAR_LON))
    location_b = _db_run(_make_doctor_practice_location(admin.company_id, territory.id, lat=22.5962, lon=88.3701))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = _nearby(headers, entity_type="doctor", radius_meters=1000)
    response.raise_for_status()
    ids = {item["entity_id"] for item in response.json()["items"]}
    assert str(location_a.id) in ids
    assert str(location_b.id) in ids


def test_geofence_validate_arrival_inside_and_outside_radius():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    retailer = _db_run(_make_retailer(admin.company_id, territory.id, lat=MR_LAT, lon=MR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    inside = client.post("/api/geofence/validate-arrival", headers=headers, json={
        "entity_type": "retailer", "entity_id": str(retailer.id),
        "latitude": MR_LAT, "longitude": MR_LON, "accuracy_meters": 10, "permission_state": "granted",
    })
    inside.raise_for_status()
    inside_body = inside.json()
    assert inside_body["inside_geofence"] is True
    assert inside_body["can_check_in"] is True

    outside = client.post("/api/geofence/validate-arrival", headers=headers, json={
        "entity_type": "retailer", "entity_id": str(retailer.id),
        "latitude": FAR_LAT, "longitude": FAR_LON, "accuracy_meters": 10, "permission_state": "granted",
    })
    outside.raise_for_status()
    outside_body = outside.json()
    assert outside_body["inside_geofence"] is False
    assert outside_body["can_check_in"] is False
    assert outside_body["warning"] is not None


def test_geofence_poor_accuracy_never_produces_a_false_valid_arrival():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    retailer = _db_run(_make_retailer(admin.company_id, territory.id, lat=MR_LAT, lon=MR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    response = client.post("/api/geofence/validate-arrival", headers=headers, json={
        "entity_type": "retailer", "entity_id": str(retailer.id),
        "latitude": MR_LAT, "longitude": MR_LON, "accuracy_meters": 500, "permission_state": "granted",
    })
    response.raise_for_status()
    body = response.json()
    assert body["accuracy_acceptable"] is False
    assert body["can_check_in"] is False


def test_geofence_out_of_scope_retailer_returns_404_not_403():
    admin = _db_run(_admin_user())
    own_territory = _db_run(_make_territory(admin.company_id, "Own"))
    other_territory = _db_run(_make_territory(admin.company_id, "Other"))
    other_retailer = _db_run(_make_retailer(admin.company_id, other_territory.id, lat=MR_LAT, lon=MR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, own_territory.id))
    headers = _login(mr["email"])

    response = client.post("/api/geofence/validate-arrival", headers=headers, json={
        "entity_type": "retailer", "entity_id": str(other_retailer.id),
        "latitude": MR_LAT, "longitude": MR_LON, "accuracy_meters": 10, "permission_state": "granted",
    })
    assert response.status_code == 404


def test_geofence_validate_arrival_never_creates_a_visit_or_attendance_record():
    from app.models.attendance import Attendance
    from app.models.retailer_visit import RetailerVisit

    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    retailer = _db_run(_make_retailer(admin.company_id, territory.id, lat=MR_LAT, lon=MR_LON))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])

    async def _counts():
        async for db in get_db():
            visits = (await db.execute(select(RetailerVisit).where(RetailerVisit.retailer_id == retailer.id))).scalars().all()
            attendance = (await db.execute(select(Attendance).where(Attendance.user_id == mr["id"]))).scalars().all()
            return len(visits), len(attendance)
        raise AssertionError("no session")

    before_visits, before_attendance = _db_run(_counts())
    client.post("/api/geofence/validate-arrival", headers=headers, json={
        "entity_type": "retailer", "entity_id": str(retailer.id),
        "latitude": MR_LAT, "longitude": MR_LON, "accuracy_meters": 10, "permission_state": "granted",
    }).raise_for_status()
    after_visits, after_attendance = _db_run(_counts())
    assert after_visits == before_visits
    assert after_attendance == before_attendance


def test_location_intelligence_settings_defaults_and_update():
    headers = _admin_headers()
    get_response = client.get("/api/location-intelligence/settings", headers=headers)
    get_response.raise_for_status()
    body = get_response.json()
    assert body["nearby_suggestions_enabled"] is True
    assert body["background_suggestions_enabled"] is False
    assert body["postgis_enabled"] is False
    assert body["distance_calculation_mode"] == "haversine_fallback"

    update_response = client.put("/api/location-intelligence/settings", headers=headers, json={"default_search_radius_meters": 2000})
    update_response.raise_for_status()
    assert float(update_response.json()["default_search_radius_meters"]) == 2000.0


def test_location_intelligence_settings_rejects_default_radius_above_maximum():
    headers = _admin_headers()
    response = client.put("/api/location-intelligence/settings", headers=headers, json={"default_search_radius_meters": 50000, "maximum_search_radius_meters": 10000})
    assert response.status_code == 422


def test_field_staff_cannot_manage_location_intelligence_settings():
    admin = _db_run(_admin_user())
    territory = _db_run(_make_territory(admin.company_id))
    mr = _db_run(_make_field_staff(admin.company_id, territory.id))
    headers = _login(mr["email"])
    response = client.get("/api/location-intelligence/settings", headers=headers)
    assert response.status_code == 403
