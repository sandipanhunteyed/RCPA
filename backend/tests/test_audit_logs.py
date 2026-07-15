from __future__ import annotations

import asyncio
import json
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password, utcnow
from app.main import app
from app.models.audit import AuditLog
from app.models.user import Company, Permission, Role, RoleCode, User

client = TestClient(app)


def _login(email: str = "admin@rcpa.local", password: str = "admin123") -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    response.raise_for_status()
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _roles(headers: dict[str, str]) -> list[dict]:
    response = client.get("/api/roles", headers=headers)
    response.raise_for_status()
    return response.json()["items"]


def _role_id(headers: dict[str, str], code: str) -> str:
    for role in _roles(headers):
        if role["code"] == code:
            return role["id"]
    raise AssertionError(f"Role {code} not found")


def _create_user(headers: dict[str, str], *, role_code: str = RoleCode.FIELD_STAFF.value) -> dict:
    suffix = uuid4().hex[:8]
    payload = {
        "name": f"Audit User {suffix}",
        "email": f"audit-{suffix}@example.com",
        "password": "secret123",
        "phone": "9876543210",
        "role_id": _role_id(headers, role_code),
        "is_active": True,
    }
    response = client.post("/api/users", headers=headers, json=payload)
    response.raise_for_status()
    return response.json()


def _db_run(coro):
    return asyncio.run(coro)


async def _seed_other_company_audit(marker: str) -> None:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        company = Company(name=f"Other {marker}", code=f"OTH{suffix}")
        db.add(company)
        await db.flush()

        permission = await db.scalar(select(Permission).where(Permission.code == "audit_logs.view"))
        role = Role(company_id=company.id, name="Other Super Admin", code=RoleCode.SUPER_ADMIN.value, permissions=[permission] if permission else [])
        db.add(role)
        await db.flush()

        user = User(
            company_id=company.id,
            role_id=role.id,
            name=f"Other User {marker}",
            email=f"other-{marker}@example.com",
            phone="9999999999",
            hashed_password=hash_password("secret123"),
        )
        db.add(user)
        await db.flush()

        db.add(AuditLog(
            company_id=company.id,
            actor_id=user.id,
            actor_name_snapshot=user.name,
            actor_email_snapshot=user.email,
            actor_role_snapshot=role.name,
            module="users",
            action="user.created",
            entity_type="users",
            entity_id=user.id,
            entity_label=marker,
            description="Other company marker",
            status="success",
            occurred_at=utcnow(),
        ))
        await db.commit()
        break


def test_super_admin_can_list_detail_and_export_audit_logs():
    headers = _login()
    listing = client.get("/api/audit-logs?page=1&size=10", headers=headers)
    listing.raise_for_status()
    payload = listing.json()
    assert "items" in payload
    assert payload["page"] == 1

    if payload["items"]:
        audit_id = payload["items"][0]["id"]
        detail = client.get(f"/api/audit-logs/{audit_id}", headers=headers)
        detail.raise_for_status()
        assert detail.json()["status"] in {"success", "failed", "denied"}

        put_response = client.put(f"/api/audit-logs/{audit_id}", headers=headers, json={})
        delete_response = client.delete(f"/api/audit-logs/{audit_id}", headers=headers)
        assert put_response.status_code == 405
        assert delete_response.status_code == 405

    csv_export = client.get("/api/audit-logs/export.csv", headers=headers)
    csv_export.raise_for_status()
    assert "text/csv" in csv_export.headers["content-type"]

    xlsx_export = client.get("/api/audit-logs/export.xlsx", headers=headers)
    xlsx_export.raise_for_status()
    assert "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" in xlsx_export.headers["content-type"]


def test_user_events_capture_changed_fields_and_redact_passwords():
    headers = _login()
    created = _create_user(headers)
    user_id = created["id"]

    create_audit = client.get(f"/api/audit-logs?action=user.created&entity_id={user_id}", headers=headers)
    create_audit.raise_for_status()
    assert create_audit.json()["total"] >= 1

    updated_name = f"Updated {uuid4().hex[:6]}"
    update_response = client.patch(
        f"/api/users/{user_id}",
        headers=headers,
        json={"name": updated_name, "phone": "9123456789"},
    )
    update_response.raise_for_status()

    updated_logs = client.get(f"/api/audit-logs?action=user.updated&entity_id={user_id}", headers=headers)
    updated_logs.raise_for_status()
    item = updated_logs.json()["items"][0]
    detail = client.get(f"/api/audit-logs/{item['id']}", headers=headers)
    detail.raise_for_status()
    changed = detail.json()["changed_fields"]
    assert "name" in changed
    assert "phone" in changed

    reset_response = client.post(f"/api/users/{user_id}/reset-password", headers=headers, json={"password": "newsecret123"})
    reset_response.raise_for_status()
    reset_logs = client.get(f"/api/audit-logs?action=user.password_reset&entity_id={user_id}", headers=headers)
    reset_logs.raise_for_status()
    reset_detail = client.get(f"/api/audit-logs/{reset_logs.json()['items'][0]['id']}", headers=headers)
    reset_detail.raise_for_status()
    serialized = json.dumps(reset_detail.json()).lower()
    assert "newsecret123" not in serialized
    assert "access_token" not in serialized
    assert "refresh_token" not in serialized


def test_login_failure_is_audited_and_filterable():
    failed_login = client.post("/api/auth/login", json={"email": "admin@rcpa.local", "password": "wrong-password"})
    assert failed_login.status_code == 401

    headers = _login()
    failed_logs = client.get("/api/audit-logs?status=failed&action=authentication.login_failed", headers=headers)
    failed_logs.raise_for_status()
    assert failed_logs.json()["total"] >= 1
    assert any(item["status"] == "failed" for item in failed_logs.json()["items"])


def test_role_permission_change_is_audited():
    headers = _login()
    role_id = _role_id(headers, RoleCode.FIELD_STAFF.value)

    permission_response = client.get(f"/api/roles/{role_id}/permissions", headers=headers)
    permission_response.raise_for_status()
    extra_permission = f"audit_logs.test_{uuid4().hex[:8]}"
    permission_codes = sorted({item["code"] for item in permission_response.json()} | {extra_permission})

    update = client.put(f"/api/roles/{role_id}/permissions", headers=headers, json={"permission_codes": permission_codes})
    update.raise_for_status()

    logs = client.get(f"/api/audit-logs?action=role.permissions_updated&entity_id={role_id}", headers=headers)
    logs.raise_for_status()
    assert logs.json()["total"] >= 1
    detail = client.get(f"/api/audit-logs/{logs.json()['items'][0]['id']}", headers=headers)
    detail.raise_for_status()
    assert "permission_codes" in detail.json()["changed_fields"]


def test_company_isolation_and_field_staff_forbidden():
    marker = f"other-company-{uuid4().hex[:8]}"
    _db_run(_seed_other_company_audit(marker))

    headers = _login()
    hidden = client.get(f"/api/audit-logs?search={marker}", headers=headers)
    hidden.raise_for_status()
    assert hidden.json()["total"] == 0

    field_staff_user = _create_user(headers, role_code=RoleCode.FIELD_STAFF.value)
    staff_headers = _login(field_staff_user["email"], "secret123")
    forbidden = client.get("/api/audit-logs", headers=staff_headers)
    assert forbidden.status_code == 403
