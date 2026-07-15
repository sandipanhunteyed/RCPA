from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.main import app
from app.models.master import Territory
from app.models.user import Role, RoleCode, User
from app.models.workforce import Division, Designation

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


async def _role_id(code: str) -> str:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.code == code))
        assert role is not None
        return str(role.id)
    raise AssertionError("Role not found")


async def _seed_workforce_dependencies(*, territory_active: bool = True) -> dict[str, str]:
    async for db in get_db():
        admin = await db.scalar(select(User).where(User.email == "admin@rcpa.local", User.is_deleted.is_(False)))
        assert admin is not None
        suffix = uuid4().hex[:8].upper()
        division = Division(company_id=admin.company_id, name=f"Division {suffix}", code=f"DIV{suffix}")
        designation = Designation(company_id=admin.company_id, name=f"Designation {suffix}", code=f"DES{suffix}")
        territory = Territory(
            company_id=admin.company_id,
            name=f"Territory {suffix}",
            area=f"Area {suffix}",
            city="Patna",
            district="Patna",
            state="Bihar",
            zone="East",
            region="Bihar",
            beat="Beat 1",
            pincode="800020",
            is_active=territory_active,
        )
        db.add(division)
        db.add(designation)
        db.add(territory)
        await db.commit()
        return {
            "division_id": str(division.id),
            "designation_id": str(designation.id),
            "territory_id": str(territory.id),
        }
    raise AssertionError("Database session unavailable")


def _create_employee(headers: dict[str, str], *, role_code: str = RoleCode.FIELD_STAFF.value, territory_id: str | None = None, manager_id: str | None = None, division_id: str | None = None, designation_id: str | None = None) -> dict:
    suffix = uuid4().hex[:8].upper()
    payload = {
        "name": f"Employee {suffix}",
        "email": f"employee-{suffix.lower()}@example.com",
        "password": "secret123",
        "phone": "9876543210",
        "role_id": _db_run(_role_id(role_code)),
        "employee_code": f"EMP-{suffix}",
        "territory_id": territory_id,
        "manager_id": manager_id,
        "division_id": division_id,
        "designation_id": designation_id,
        "work_type": "on_field",
        "employment_status": "active",
        "is_active": True,
    }
    response = client.post("/api/employees", headers=headers, json=payload)
    response.raise_for_status()
    return response.json()


def test_employee_create_update_activate_and_assignment_sync():
    headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())

    created = _create_employee(
        headers,
        territory_id=deps["territory_id"],
        manager_id=str(admin.id),
        division_id=deps["division_id"],
        designation_id=deps["designation_id"],
    )
    assert created["employee_code"].startswith("EMP-")
    assert created["territory_id"] == deps["territory_id"]
    assert created["manager_id"] == str(admin.id)

    detail = client.get(f"/api/employees/{created['id']}", headers=headers)
    detail.raise_for_status()
    assert detail.json()["designation_id"] == deps["designation_id"]

    assignments = client.get(f"/api/employees/{created['id']}/assignments", headers=headers)
    assignments.raise_for_status()
    payload = assignments.json()
    assert len(payload["manager_assignments"]) == 1
    assert len(payload["territory_assignments"]) == 1
    assert payload["manager_assignments"][0]["manager_id"] == str(admin.id)
    assert payload["territory_assignments"][0]["territory_id"] == deps["territory_id"]

    updated = client.patch(
        f"/api/employees/{created['id']}",
        headers=headers,
        json={"phone": "9123456789", "employment_status": "on_hold"},
    )
    updated.raise_for_status()
    assert updated.json()["phone"] == "9123456789"
    assert updated.json()["employment_status"] == "on_hold"

    deactivated = client.post(f"/api/employees/{created['id']}/deactivate", headers=headers)
    deactivated.raise_for_status()
    assert deactivated.json()["is_active"] is False

    activated = client.post(f"/api/employees/{created['id']}/activate", headers=headers)
    activated.raise_for_status()
    assert activated.json()["is_active"] is True


def test_manager_assignment_closes_previous_primary_history():
    headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())
    replacement_manager = _create_employee(headers, role_code=RoleCode.MANAGER.value, territory_id=deps["territory_id"])
    employee = _create_employee(headers, territory_id=deps["territory_id"], manager_id=str(admin.id))

    changed = client.post(
        f"/api/employees/{employee['id']}/manager-assignments",
        headers=headers,
        json={"manager_id": replacement_manager["id"]},
    )
    changed.raise_for_status()

    assignments = client.get(f"/api/employees/{employee['id']}/assignments", headers=headers)
    assignments.raise_for_status()
    rows = assignments.json()["manager_assignments"]
    assert len(rows) >= 2
    active_rows = [row for row in rows if row["is_active"]]
    inactive_rows = [row for row in rows if not row["is_active"]]
    assert len(active_rows) == 1
    assert active_rows[0]["manager_id"] == replacement_manager["id"]
    assert inactive_rows[0]["effective_to"] is not None


def test_prevent_self_manager_and_circular_manager_hierarchy():
    headers = _login()
    deps = _db_run(_seed_workforce_dependencies())
    manager = _create_employee(headers, role_code=RoleCode.MANAGER.value, territory_id=deps["territory_id"])
    child = _create_employee(headers, territory_id=deps["territory_id"], manager_id=manager["id"])

    self_assign = client.post(
        f"/api/employees/{child['id']}/manager-assignments",
        headers=headers,
        json={"manager_id": child["id"]},
    )
    assert self_assign.status_code == 422

    circular = client.post(
        f"/api/employees/{manager['id']}/manager-assignments",
        headers=headers,
        json={"manager_id": child["id"]},
    )
    assert circular.status_code == 422


def test_inactive_territory_assignment_is_rejected():
    headers = _login()
    inactive = _db_run(_seed_workforce_dependencies(territory_active=False))
    employee = _create_employee(headers)

    response = client.post(
        f"/api/employees/{employee['id']}/territory-assignments",
        headers=headers,
        json={"territory_id": inactive["territory_id"]},
    )
    assert response.status_code == 422


def test_users_endpoint_preserves_assignment_sync():
    headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())
    suffix = uuid4().hex[:8].upper()
    payload = {
        "name": f"Legacy User {suffix}",
        "email": f"legacy-{suffix.lower()}@example.com",
        "password": "secret123",
        "phone": "9876543210",
        "role_id": _db_run(_role_id(RoleCode.FIELD_STAFF.value)),
        "territory_id": deps["territory_id"],
        "manager_id": str(admin.id),
        "is_active": True,
    }
    created = client.post("/api/users", headers=headers, json=payload)
    created.raise_for_status()
    user_id = created.json()["id"]

    assignments = client.get(f"/api/employees/{user_id}/assignments", headers=headers)
    assignments.raise_for_status()
    data = assignments.json()
    assert len(data["manager_assignments"]) == 1
    assert len(data["territory_assignments"]) == 1
    assert data["manager_assignments"][0]["manager_id"] == str(admin.id)
    assert data["territory_assignments"][0]["territory_id"] == deps["territory_id"]

