from __future__ import annotations

import asyncio
from datetime import date, timedelta
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.attendance import Attendance
from app.models.leave import LeaveType
from app.models.user import Role, RoleCode, User

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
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


async def _create_user(company_id, role_code: str, manager_id=None) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == role_code))
        assert role is not None
        suffix = uuid4().hex[:8].lower()
        email = f"{role_code}-leave-{suffix}@example.com"
        user = User(company_id=company_id, role_id=role.id, manager_id=manager_id, name=f"{role_code} {suffix}", email=email, phone="9876500000", hashed_password=hash_password("secret123"))
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": email, "password": "secret123"}
    raise AssertionError("no session")


async def _leave_type(company_id, name: str, quota: int = 12) -> str:
    async for db in get_db():
        row = LeaveType(company_id=company_id, name=name, code=name[:3].upper() + uuid4().hex[:4], annual_quota_days=quota)
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return str(row.id)
    raise AssertionError("no session")


async def _attendance_rows(company_id, user_id) -> list[Attendance]:
    async for db in get_db():
        rows = list((await db.scalars(select(Attendance).where(Attendance.company_id == company_id, Attendance.user_id == user_id))).all())
        return rows
    raise AssertionError("no session")


def _apply_leave(headers, leave_type_id: str, start: date, end: date, reason="Family function"):
    response = client.post(
        "/api/leave-requests", headers=headers,
        json={"leave_type_id": leave_type_id, "start_date": start.isoformat(), "end_date": end.isoformat(), "reason": reason},
    )
    response.raise_for_status()
    return response.json()


def test_field_staff_can_apply_and_manager_can_approve_marking_attendance():
    admin = _db_run(_admin_user())
    manager = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager["id"]))
    leave_type_id = _db_run(_leave_type(admin.company_id, f"Casual-{uuid4().hex[:6]}"))

    staff_headers = _login(staff["email"], staff["password"])
    start = date.today() + timedelta(days=10)
    end = start + timedelta(days=2)
    request = _apply_leave(staff_headers, leave_type_id, start, end)
    assert request["status"] == "pending"
    assert request["total_days"] == 3
    assert request["user_name"]

    manager_headers = _login(manager["email"], manager["password"])
    approved = client.post(f"/api/leave-requests/{request['id']}/approve", headers=manager_headers, json={"remarks": "Approved, enjoy"})
    approved.raise_for_status()
    body = approved.json()
    assert body["status"] == "approved"
    assert body["reviewer_name"]

    rows = _db_run(_attendance_rows(admin.company_id, staff["id"]))
    on_leave_rows = [row for row in rows if row.leave_request_id is not None]
    assert len(on_leave_rows) == 3
    assert all(row.status == "on_leave" for row in on_leave_rows)
    dates_marked = {row.attendance_date for row in on_leave_rows}
    assert dates_marked == {start + timedelta(days=i) for i in range(3)}


def test_manager_cannot_approve_a_request_outside_their_team():
    admin = _db_run(_admin_user())
    manager_a = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    manager_b = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager_a["id"]))
    leave_type_id = _db_run(_leave_type(admin.company_id, f"Sick-{uuid4().hex[:6]}"))

    staff_headers = _login(staff["email"], staff["password"])
    start = date.today() + timedelta(days=20)
    request = _apply_leave(staff_headers, leave_type_id, start, start)

    other_manager_headers = _login(manager_b["email"], manager_b["password"])
    response = client.post(f"/api/leave-requests/{request['id']}/approve", headers=other_manager_headers, json={})
    assert response.status_code == 403


def test_field_staff_cannot_approve_leave_requests_at_all():
    admin = _db_run(_admin_user())
    manager = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager["id"]))
    other_staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager["id"]))
    leave_type_id = _db_run(_leave_type(admin.company_id, f"Earned-{uuid4().hex[:6]}"))

    staff_headers = _login(staff["email"], staff["password"])
    start = date.today() + timedelta(days=30)
    request = _apply_leave(staff_headers, leave_type_id, start, start)

    other_headers = _login(other_staff["email"], other_staff["password"])
    response = client.post(f"/api/leave-requests/{request['id']}/approve", headers=other_headers, json={})
    assert response.status_code == 403


def test_reject_requires_remarks_and_sets_status():
    admin = _db_run(_admin_user())
    manager = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager["id"]))
    leave_type_id = _db_run(_leave_type(admin.company_id, f"Unpaid-{uuid4().hex[:6]}"))

    staff_headers = _login(staff["email"], staff["password"])
    start = date.today() + timedelta(days=40)
    request = _apply_leave(staff_headers, leave_type_id, start, start)

    manager_headers = _login(manager["email"], manager["password"])
    missing_remarks = client.post(f"/api/leave-requests/{request['id']}/reject", headers=manager_headers, json={})
    assert missing_remarks.status_code == 422

    rejected = client.post(f"/api/leave-requests/{request['id']}/reject", headers=manager_headers, json={"remarks": "Understaffed that week"})
    rejected.raise_for_status()
    assert rejected.json()["status"] == "rejected"

    rows = _db_run(_attendance_rows(admin.company_id, staff["id"]))
    assert not any(row.leave_request_id is not None for row in rows)


def test_owner_can_cancel_while_pending_but_not_after_approval():
    admin = _db_run(_admin_user())
    manager = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager["id"]))
    leave_type_id = _db_run(_leave_type(admin.company_id, f"Casual-{uuid4().hex[:6]}"))

    staff_headers = _login(staff["email"], staff["password"])
    start = date.today() + timedelta(days=50)
    request = _apply_leave(staff_headers, leave_type_id, start, start)

    cancelled = client.post(f"/api/leave-requests/{request['id']}/cancel", headers=staff_headers, json={})
    cancelled.raise_for_status()
    assert cancelled.json()["status"] == "cancelled"

    request2 = _apply_leave(staff_headers, leave_type_id, start + timedelta(days=1), start + timedelta(days=1))
    manager_headers = _login(manager["email"], manager["password"])
    client.post(f"/api/leave-requests/{request2['id']}/approve", headers=manager_headers, json={}).raise_for_status()

    self_cancel_after_approval = client.post(f"/api/leave-requests/{request2['id']}/cancel", headers=staff_headers, json={})
    assert self_cancel_after_approval.status_code == 403

    manager_cancel = client.post(f"/api/leave-requests/{request2['id']}/cancel", headers=manager_headers, json={})
    manager_cancel.raise_for_status()
    assert manager_cancel.json()["status"] == "cancelled"

    rows = _db_run(_attendance_rows(admin.company_id, staff["id"]))
    assert not any(row.leave_request_id is not None for row in rows)


def test_leave_balance_reflects_approved_days_used():
    admin = _db_run(_admin_user())
    manager = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    staff = _db_run(_create_user(admin.company_id, RoleCode.FIELD_STAFF.value, manager_id=manager["id"]))
    leave_type_id = _db_run(_leave_type(admin.company_id, f"Casual-{uuid4().hex[:6]}", quota=10))

    staff_headers = _login(staff["email"], staff["password"])
    start = date.today() + timedelta(days=60)
    end = start + timedelta(days=3)
    request = _apply_leave(staff_headers, leave_type_id, start, end)

    manager_headers = _login(manager["email"], manager["password"])
    client.post(f"/api/leave-requests/{request['id']}/approve", headers=manager_headers, json={}).raise_for_status()

    balance = client.get(f"/api/leave-requests/balance?year={start.year}", headers=staff_headers)
    balance.raise_for_status()
    entry = next(item for item in balance.json()["balances"] if item["leave_type_id"] == leave_type_id)
    assert entry["used_days"] == 4
    assert entry["remaining_days"] == 6


def test_admin_leave_types_crud_is_admin_only():
    admin = _db_run(_admin_user())
    manager = _db_run(_create_user(admin.company_id, RoleCode.MANAGER.value))
    admin_headers = _login("admin@rcpa.local", "admin123")
    manager_headers = _login(manager["email"], manager["password"])

    forbidden = client.post("/api/leave-types", headers=manager_headers, json={"name": f"Blocked-{uuid4().hex[:6]}"})
    assert forbidden.status_code == 403

    created = client.post("/api/leave-types", headers=admin_headers, json={"name": f"Maternity-{uuid4().hex[:6]}", "annual_quota_days": 90})
    created.raise_for_status()
    assert created.json()["annual_quota_days"] == 90
