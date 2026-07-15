from __future__ import annotations

import asyncio
from io import BytesIO
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.main import app
from app.models.audit import AuditLog
from app.models.master import Territory
from app.models.user import Role, RoleCode, User
from app.models.workforce import Designation, Division, Region, Zone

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
        zone = Zone(company_id=admin.company_id, name=f"Zone {suffix}", code=f"ZONE{suffix}")
        region = Region(company_id=admin.company_id, name=f"Region {suffix}", code=f"REG{suffix}")
        division = Division(company_id=admin.company_id, name=f"Division {suffix}", code=f"DIV{suffix}")
        designation = Designation(company_id=admin.company_id, name=f"Designation {suffix}", code=f"DES{suffix}")
        territory = Territory(
            company_id=admin.company_id,
            name=f"Territory {suffix}",
            area=f"Area {suffix}",
            city="Patna",
            district="Patna",
            state="Bihar",
            zone="East Zone",
            region="Bihar Region",
            beat="Beat 1",
            pincode="800020",
            is_active=territory_active,
            zone_id=zone.id,
            region_id=region.id,
        )
        db.add_all([zone, region, division, designation])
        await db.flush()
        territory.zone_id = zone.id
        territory.region_id = region.id
        db.add(territory)
        await db.commit()
        return {
            "zone_id": str(zone.id),
            "region_id": str(region.id),
            "division_id": str(division.id),
            "designation_id": str(designation.id),
            "territory_id": str(territory.id),
            "zone_code": zone.code,
            "region_code": region.code,
            "division_code": division.code,
            "designation_code": designation.code,
            "territory_name": territory.name,
            "territory_area": territory.area,
        }
    raise AssertionError("Database session unavailable")


def _create_employee(
    headers: dict[str, str],
    *,
    role_code: str = RoleCode.FIELD_STAFF.value,
    territory_id: str | None = None,
    manager_id: str | None = None,
    division_id: str | None = None,
    designation_id: str | None = None,
    suffix: str | None = None,
) -> dict:
    suffix = suffix or uuid4().hex[:8].upper()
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


def test_workforce_hierarchy_scope_and_summary():
    admin_headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())

    manager = _create_employee(
        admin_headers,
        role_code=RoleCode.MANAGER.value,
        territory_id=deps["territory_id"],
        manager_id=str(admin.id),
        division_id=deps["division_id"],
        designation_id=deps["designation_id"],
    )
    child = _create_employee(
        admin_headers,
        role_code=RoleCode.FIELD_STAFF.value,
        territory_id=deps["territory_id"],
        manager_id=manager["id"],
        division_id=deps["division_id"],
        designation_id=deps["designation_id"],
    )

    admin_tree = client.get("/api/workforce/hierarchy", headers=admin_headers)
    admin_tree.raise_for_status()
    assert admin_tree.json()["items"]

    manager_headers = _login(manager["email"], "secret123")
    manager_tree = client.get("/api/workforce/hierarchy", headers=manager_headers)
    manager_tree.raise_for_status()
    payload = manager_tree.json()
    assert len(payload["items"]) == 1
    assert payload["items"][0]["user_id"] == manager["id"]
    assert payload["items"][0]["direct_report_count"] >= 1
    assert payload["items"][0]["children"][0]["user_id"] == child["id"]

    staff_headers = _login(child["email"], "secret123")
    staff_tree = client.get("/api/workforce/hierarchy", headers=staff_headers)
    staff_tree.raise_for_status()
    assert len(staff_tree.json()["items"]) == 1
    assert staff_tree.json()["items"][0]["user_id"] == child["id"]
    assert staff_tree.json()["items"][0]["children"] == []

    summary = client.get("/api/workforce/summary", headers=manager_headers)
    summary.raise_for_status()
    data = summary.json()
    assert data["total_employees"] >= 2
    assert data["managers_count"] >= 1


def test_workforce_hierarchy_handles_legacy_cycle_safely():
    headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())
    manager = _create_employee(headers, role_code=RoleCode.MANAGER.value, territory_id=deps["territory_id"], manager_id=str(admin.id))
    child = _create_employee(headers, territory_id=deps["territory_id"], manager_id=manager["id"])

    async def _create_cycle():
        async for db in get_db():
            manager_row = await db.get(User, manager["id"])
            child_row = await db.get(User, child["id"])
            assert manager_row and child_row
            manager_row.manager_id = child_row.id
            child_row.manager_id = manager_row.id
            await db.commit()
            return

    _db_run(_create_cycle())

    response = client.get("/api/workforce/hierarchy", headers=headers)
    response.raise_for_status()
    assert response.json()["warnings"]


def test_manager_and_territory_history_endpoints_are_newest_first_and_sync_legacy_fields():
    headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())
    deps_two = _db_run(_seed_workforce_dependencies())
    replacement_manager = _create_employee(headers, role_code=RoleCode.MANAGER.value, territory_id=deps["territory_id"])
    employee = _create_employee(headers, territory_id=deps["territory_id"], manager_id=str(admin.id))

    manager_change = client.post(
        f"/api/employees/{employee['id']}/manager-assignments",
        headers=headers,
        json={"manager_id": replacement_manager["id"]},
    )
    manager_change.raise_for_status()
    territory_change = client.post(
        f"/api/employees/{employee['id']}/territory-assignments",
        headers=headers,
        json={"territory_id": deps_two["territory_id"]},
    )
    territory_change.raise_for_status()

    manager_history = client.get(f"/api/employees/{employee['id']}/manager-history", headers=headers)
    manager_history.raise_for_status()
    manager_rows = manager_history.json()
    assert manager_rows[0]["manager_id"] == replacement_manager["id"]
    assert manager_rows[0]["is_active"] is True
    assert any(row["effective_to"] is not None for row in manager_rows[1:])

    territory_history = client.get(f"/api/employees/{employee['id']}/territory-history", headers=headers)
    territory_history.raise_for_status()
    territory_rows = territory_history.json()
    assert territory_rows[0]["territory_id"] == deps_two["territory_id"]
    assert territory_rows[0]["is_active"] is True
    assert any(row["effective_to"] is not None for row in territory_rows[1:])

    detail = client.get(f"/api/employees/{employee['id']}", headers=headers)
    detail.raise_for_status()
    assert detail.json()["manager_id"] == replacement_manager["id"]
    assert detail.json()["territory_id"] == deps_two["territory_id"]


def test_employee_sample_preview_commit_export_and_audit():
    headers = _login()
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_workforce_dependencies())
    manager = _create_employee(headers, role_code=RoleCode.MANAGER.value, territory_id=deps["territory_id"])

    sample = client.get("/api/employees/sample.csv", headers=headers)
    sample.raise_for_status()
    assert "employee_code,name,email,phone,role_code" in sample.text

    import_suffix = uuid4().hex[:8].upper()
    employee_code = f"EMP-{import_suffix}"
    employee_email = f"csv.employee.{import_suffix.lower()}@example.com"
    csv_body = (
        "employee_code,name,email,phone,role_code,designation_code,division_code,manager_employee_code,territory_code,work_type,joining_date,employment_status,account_status\n"
        f"{employee_code},CSV Employee,{employee_email},9876543210,field_staff,{deps['designation_code']},{deps['division_code']},{manager['employee_code']},{deps['territory_name']},on_field,2026-07-01,active,active\n"
    )
    preview = client.post(
        "/api/employees/bulk-import/preview",
        headers=headers,
        files={"file": ("employees.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
    )
    preview.raise_for_status()
    preview_payload = preview.json()
    assert preview_payload["valid_rows"] == 1
    assert preview_payload["created"] == 1

    async def _find_employee():
        async for db in get_db():
            return await db.scalar(select(User).where(User.email == employee_email, User.is_deleted.is_(False)))
        return None

    assert _db_run(_find_employee()) is None

    commit = client.post(
        "/api/employees/bulk-import/commit",
        headers=headers,
        data={"preview_token": preview_payload["preview_token"]},
        files={"file": ("employees.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
    )
    commit.raise_for_status()
    assert commit.json()["created"] == 1

    created = _db_run(_find_employee())
    assert created is not None

    rerun_preview = client.post(
        "/api/employees/bulk-import/preview",
        headers=headers,
        files={"file": ("employees.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
    )
    rerun_preview.raise_for_status()
    rerun_commit = client.post(
        "/api/employees/bulk-import/commit",
        headers=headers,
        data={"preview_token": rerun_preview.json()["preview_token"]},
        files={"file": ("employees.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
    )
    rerun_commit.raise_for_status()
    assert rerun_commit.json()["updated"] >= 1

    exported = client.get("/api/employees/export.csv", headers=headers, params={"search": employee_code})
    exported.raise_for_status()
    assert "Employee Code,Name,Email,Phone,Role,Designation,Division" in exported.text
    assert employee_code in exported.text

    async def _audit_actions():
        async for db in get_db():
            return list(
                (
                    await db.scalars(
                        select(AuditLog.action).where(
                            AuditLog.company_id == admin.company_id,
                            AuditLog.entity_type == "employee",
                            AuditLog.action.in_(["employee.import_previewed", "employee.imported", "employee.exported"]),
                        )
                    )
                ).all()
            )
        return []

    actions = _db_run(_audit_actions())
    assert "employee.import_previewed" in actions
    assert "employee.imported" in actions
    assert "employee.exported" in actions


def test_employee_import_preview_rejects_invalid_manager_without_writing():
    headers = _login()
    deps = _db_run(_seed_workforce_dependencies())
    csv_body = (
        "employee_code,name,email,phone,role_code,designation_code,division_code,manager_employee_code,territory_code,work_type,joining_date,employment_status,account_status\n"
        f"EMP-BAD-01,Bad Manager,bad.manager@example.com,9876543210,field_staff,{deps['designation_code']},{deps['division_code']},UNKNOWN-MGR,{deps['territory_name']},on_field,2026-07-01,active,active\n"
    )
    preview = client.post(
        "/api/employees/bulk-import/preview",
        headers=headers,
        files={"file": ("employees.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
    )
    preview.raise_for_status()
    payload = preview.json()
    assert payload["failed"] >= 1
    assert any(error["field"] == "manager_employee_code" for error in payload["errors"])


def test_workforce_master_routes_support_sample_preview_commit_and_export():
    headers = _login()
    cases = [
        ("divisions", "name,code,description,is_active\nNorth Division,NORTH,North team,true\n", "North Division"),
        ("designations", "name,code,description,is_active\nRegional Manager,RM,Regional manager,true\n", "Regional Manager"),
        ("zones", "name,code,description,is_active\nNorth Zone,NZ,Zone sample,true\n", "North Zone"),
        ("regions", "name,code,description,is_active\nNorth Region,NR,Region sample,true\n", "North Region"),
    ]
    for route, csv_body, expected in cases:
        sample = client.get(f"/api/{route}/sample.csv", headers=headers)
        sample.raise_for_status()
        preview = client.post(
            f"/api/{route}/bulk-import/preview",
            headers=headers,
            files={"file": (f"{route}.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
        )
        preview.raise_for_status()
        assert preview.json()["valid_rows"] == 1
        commit = client.post(
            f"/api/{route}/bulk-import/commit",
            headers=headers,
            files={"file": (f"{route}.csv", BytesIO(csv_body.encode("utf-8")), "text/csv")},
        )
        commit.raise_for_status()
        exported = client.get(f"/api/{route}/export.csv", headers=headers)
        exported.raise_for_status()
        assert expected in exported.text


def test_workforce_openapi_contract_contains_new_endpoints():
    spec = client.get("/api/openapi.json")
    spec.raise_for_status()
    paths = spec.json()["paths"]
    assert "/api/workforce/hierarchy" in paths
    assert "/api/workforce/hierarchy/{user_id}" in paths
    assert "/api/workforce/summary" in paths
    assert "/api/employees/{user_id}/manager-history" in paths
    assert "/api/employees/{user_id}/territory-history" in paths
