from __future__ import annotations

import asyncio
from datetime import date
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password, utcnow
from app.main import app
from app.models.attendance import Attendance
from app.models.user import Role, RoleCode, User

client = TestClient(app)

GPS_PAYLOAD = {"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"}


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
    raise AssertionError("no session")


async def _create_field_staff_user(company_id) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.FIELD_STAFF.value))
        assert role is not None
        suffix = uuid4().hex[:8].upper()
        email = f"mr-att-{suffix.lower()}@example.com"
        user = User(company_id=company_id, role_id=role.id, name=f"MR {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123"))
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": email, "password": "secret123"}
    raise AssertionError("no session")


async def _clear_today_attendance(company_id, user_id) -> None:
    async for db in get_db():
        record = await db.scalar(select(Attendance).where(Attendance.company_id == company_id, Attendance.user_id == user_id, Attendance.attendance_date == utcnow().date()))
        if record:
            await db.delete(record)
            await db.commit()
        return
    raise AssertionError("no session")


def _set_lock(admin_headers: dict[str, str], enabled: bool, lock_time: str = "10:30") -> None:
    res = client.put("/api/attendance/lock-settings", headers=admin_headers, json={"attendance_lock_enabled": enabled, "attendance_lock_time": lock_time})
    res.raise_for_status()


def test_punch_in_then_duplicate_punch_in_is_rejected():
    admin = _db_run(_admin_user())
    admin_headers = _login()
    _set_lock(admin_headers, False)
    try:
        mr = _db_run(_create_field_staff_user(admin.company_id))
        _db_run(_clear_today_attendance(admin.company_id, mr["id"]))
        headers = _login(mr["email"], mr["password"])

        first = client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD)
        first.raise_for_status()
        assert first.json()["status"] == "present"
        assert first.json()["punch_in_at"] is not None

        duplicate = client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD)
        assert duplicate.status_code == 422
    finally:
        _set_lock(admin_headers, True, "10:30")


def test_punch_out_without_punch_in_is_rejected():
    admin = _db_run(_admin_user())
    mr = _db_run(_create_field_staff_user(admin.company_id))
    _db_run(_clear_today_attendance(admin.company_id, mr["id"]))
    headers = _login(mr["email"], mr["password"])

    response = client.post("/api/attendance/punch-out", headers=headers, json=GPS_PAYLOAD)
    assert response.status_code == 422


def test_punch_out_computes_total_hours_and_status():
    admin = _db_run(_admin_user())
    admin_headers = _login()
    _set_lock(admin_headers, False)
    try:
        mr = _db_run(_create_field_staff_user(admin.company_id))
        _db_run(_clear_today_attendance(admin.company_id, mr["id"]))
        headers = _login(mr["email"], mr["password"])

        client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD).raise_for_status()
        out = client.post("/api/attendance/punch-out", headers=headers, json=GPS_PAYLOAD)
        out.raise_for_status()
        body = out.json()
        assert body["punch_out_at"] is not None
        assert body["total_hours"] is not None
        # Punch-in and punch-out happen back-to-back in this test, so elapsed time is well under
        # the 4-hour full-day threshold -- status should reflect a half day.
        assert body["status"] == "half_day"

        duplicate_out = client.post("/api/attendance/punch-out", headers=headers, json=GPS_PAYLOAD)
        assert duplicate_out.status_code == 422
    finally:
        _set_lock(admin_headers, True, "10:30")


def test_my_attendance_lists_the_punched_record():
    admin = _db_run(_admin_user())
    admin_headers = _login()
    _set_lock(admin_headers, False)
    try:
        mr = _db_run(_create_field_staff_user(admin.company_id))
        _db_run(_clear_today_attendance(admin.company_id, mr["id"]))
        headers = _login(mr["email"], mr["password"])

        client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD).raise_for_status()

        mine = client.get("/api/attendance/me", headers=headers)
        mine.raise_for_status()
        body = mine.json()
        assert body["total"] >= 1
        assert body["items"][0]["user_id"] == mr["id"]
    finally:
        _set_lock(admin_headers, True, "10:30")


def test_attendance_lock_blocks_and_unlock_allows_punch_in():
    admin = _db_run(_admin_user())
    admin_headers = _login()
    _set_lock(admin_headers, True, "00:01")
    try:
        mr = _db_run(_create_field_staff_user(admin.company_id))
        _db_run(_clear_today_attendance(admin.company_id, mr["id"]))
        headers = _login(mr["email"], mr["password"])

        blocked = client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD)
        assert blocked.status_code == 422

        client.post("/api/attendance/unlock", headers=admin_headers, json={"user_id": mr["id"]}).raise_for_status()
        allowed = client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD)
        allowed.raise_for_status()
        assert allowed.json()["status"] == "present"
    finally:
        _set_lock(admin_headers, True, "10:30")


def test_punch_in_captures_gps_and_imei_and_blocks_mismatch():
    admin = _db_run(_admin_user())
    admin_headers = _login()
    _set_lock(admin_headers, False)
    try:
        mr = _db_run(_create_field_staff_user(admin.company_id))
        _db_run(_clear_today_attendance(admin.company_id, mr["id"]))
        headers = {**_login(mr["email"], mr["password"]), "X-Device-IMEI": "356938035643809"}

        res = client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD)
        res.raise_for_status()
        body = res.json()
        assert body["punch_in_device_imei"] == "356938035643809"
        assert float(body["punch_in_latitude"]) == 12.9
        assert float(body["punch_in_longitude"]) == 77.5

        mismatch_headers = {"Authorization": headers["Authorization"], "X-Device-IMEI": "999999999999999"}
        blocked = client.post("/api/attendance/punch-out", headers=mismatch_headers, json=GPS_PAYLOAD)
        assert blocked.status_code == 403
    finally:
        _set_lock(admin_headers, True, "10:30")


def test_admin_can_mark_attendance_override():
    admin = _db_run(_admin_user())
    mr = _db_run(_create_field_staff_user(admin.company_id))
    headers = _login()
    target_date = date.today().isoformat()

    marked = client.post(
        "/api/attendance/mark", headers=headers,
        json={"user_id": mr["id"], "attendance_date": target_date, "status": "on_leave", "remarks": "Approved leave"},
    )
    marked.raise_for_status()
    body = marked.json()
    assert body["status"] == "on_leave"
    assert body["marked_by_user_id"] == str(admin.id)


def test_field_staff_cannot_view_the_admin_attendance_list():
    admin = _db_run(_admin_user())
    mr = _db_run(_create_field_staff_user(admin.company_id))
    headers = _login(mr["email"], mr["password"])

    response = client.get("/api/attendance", headers=headers)
    assert response.status_code == 403
