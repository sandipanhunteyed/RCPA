from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.audit import AuditLog
from app.models.master import Degree, Doctor, Hospital, Retailer, Speciality, Territory
from app.models.master_request import MasterRequest, MasterRequestStatus, MasterRequestType, MasterRequestValue
from app.models.notification import Notification
from app.models.user import Company, Role, RoleCode, User
from app.services.master_upsert_service import normalize_name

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
    raise AssertionError("Database unavailable")


async def _create_user(
    *,
    company_id,
    role_code: str,
    name: str,
    email: str,
    password: str,
    manager_id=None,
) -> User:
    async for db in get_db():
        role = await db.scalar(
            select(Role).where(
                Role.company_id == company_id,
                Role.code == role_code,
                Role.is_deleted.is_(False),
            )
        )
        assert role is not None
        user = User(
            company_id=company_id,
            role_id=role.id,
            manager_id=manager_id,
            name=name,
            email=email,
            phone="9876543210",
            hashed_password=hash_password(password),
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user
    raise AssertionError("Database unavailable")


async def _seed_doctor_request_dependencies(company_id) -> dict[str, str]:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        territory = Territory(
            company_id=company_id,
            name=f"Request Territory {suffix}",
            area=f"Request Area {suffix}",
            city="Patna",
            district="Patna",
            state="Bihar",
            zone="East Zone",
            region="Bihar Region",
            beat="Beat 1",
            pincode="800020",
        )
        speciality = Speciality(company_id=company_id, name=f"Spec {suffix}", code=f"SPEC{suffix}")
        degree = Degree(company_id=company_id, name=f"Degree {suffix}", code=f"DEG{suffix}")
        db.add_all([territory, speciality, degree])
        await db.flush()
        hospital = Hospital(
            company_id=company_id,
            name=f"Hospital {suffix}",
            normalized_name=normalize_name(f"Hospital {suffix}"),
            hospital_code=f"HOSP{suffix}",
            territory_id=territory.id,
            phone="9876500000",
        )
        db.add(hospital)
        await db.commit()
        return {
            "territory_id": str(territory.id),
            "speciality_id": str(speciality.id),
            "degree_id": str(degree.id),
            "hospital_id": str(hospital.id),
        }
    raise AssertionError("Database unavailable")


async def _count_doctors(company_id, *, registration_number: str | None = None) -> int:
    async for db in get_db():
        stmt = select(func.count()).select_from(Doctor).where(
            Doctor.company_id == company_id,
            Doctor.is_deleted.is_(False),
        )
        if registration_number:
            stmt = stmt.where(Doctor.registration_number == registration_number)
        return int((await db.scalar(stmt)) or 0)
    raise AssertionError("Database unavailable")


def test_master_request_create_submit_approve_doctor_request_persists_master_and_side_effects():
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_doctor_request_dependencies(admin.company_id))
    suffix = uuid4().hex[:8].lower()
    requester = _db_run(
        _create_user(
            company_id=admin.company_id,
            role_code=RoleCode.FIELD_STAFF.value,
            name=f"Requester {suffix}",
            email=f"requester-{suffix}@example.com",
            password="secret123",
        )
    )
    requester_headers = _login(requester.email, "secret123")
    admin_headers = _login("admin@rcpa.local", "admin123")
    unique_phone = f"9{int(suffix, 16) % 1000000000:09d}"

    create_payload = {
        "master_type": "doctor",
        "description": "Requested from field survey follow-up",
        "values": {
            "name": f"Dr Request {suffix}",
            "phone": unique_phone,
            "registration_number": f"REG-{suffix.upper()}",
            "territory_id": deps["territory_id"],
            "hospital_id": deps["hospital_id"],
            "speciality_id": deps["speciality_id"],
            "degree_id": deps["degree_id"],
        },
    }
    created = client.post("/api/master-requests", headers=requester_headers, json=create_payload)
    created.raise_for_status()
    request_id = created.json()["id"]

    submitted = client.post(f"/api/master-requests/{request_id}/submit", headers=requester_headers)
    submitted.raise_for_status()
    assert submitted.json()["request"]["status"] == MasterRequestStatus.SUBMITTED.value

    review = client.post(
        f"/api/admin/master-requests/{request_id}/start-review",
        headers=admin_headers,
        json={"comment": "Checking doctor details"},
    )
    review.raise_for_status()
    assert review.json()["request"]["status"] == MasterRequestStatus.UNDER_REVIEW.value

    approved = client.post(f"/api/admin/master-requests/{request_id}/approve", headers=admin_headers)
    approved.raise_for_status()
    body = approved.json()["request"]
    assert body["status"] == MasterRequestStatus.APPROVED.value
    assert body["created_master_type"] == MasterRequestType.DOCTOR.value
    assert body["created_master_id"]

    async def _assertions():
        async for db in get_db():
            doctor = await db.scalar(
                select(Doctor).where(
                    Doctor.company_id == admin.company_id,
                    Doctor.registration_number == f"REG-{suffix.upper()}",
                    Doctor.is_deleted.is_(False),
                )
            )
            assert doctor is not None
            assert doctor.phone == unique_phone

            notifications = list(
                (
                    await db.scalars(
                        select(Notification).where(
                            Notification.company_id == admin.company_id,
                            Notification.entity_type == "master_request",
                            Notification.entity_id == request_id,
                        )
                    )
                ).all()
            )
            notification_types = {item.type for item in notifications}
            assert "master_request_submitted" in notification_types
            assert "master_request_approved" in notification_types

            actions = list(
                (
                    await db.scalars(
                        select(AuditLog.action).where(
                            AuditLog.company_id == admin.company_id,
                            AuditLog.entity_type == "master_request",
                            AuditLog.entity_id == request_id,
                        )
                    )
                ).all()
            )
            assert "master_request.created" in actions
            assert "master_request.submitted" in actions
            assert "master_request.under_review" in actions
            assert "master_request.approved" in actions
            assert "master_request.official_master_created" in actions

    _db_run(_assertions())


def test_master_request_manager_team_visibility_recommend_and_reject():
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_doctor_request_dependencies(admin.company_id))
    suffix = uuid4().hex[:8].lower()
    manager = _db_run(
        _create_user(
            company_id=admin.company_id,
            role_code=RoleCode.MANAGER.value,
            name=f"Manager {suffix}",
            email=f"manager-{suffix}@example.com",
            password="secret123",
            manager_id=admin.id,
        )
    )
    requester = _db_run(
        _create_user(
            company_id=admin.company_id,
            role_code=RoleCode.FIELD_STAFF.value,
            name=f"Rep {suffix}",
            email=f"rep-{suffix}@example.com",
            password="secret123",
            manager_id=manager.id,
        )
    )
    manager_headers = _login(manager.email, "secret123")
    requester_headers = _login(requester.email, "secret123")
    admin_headers = _login("admin@rcpa.local", "admin123")

    created = client.post(
        "/api/master-requests",
        headers=requester_headers,
        json={
            "master_type": "retailer",
            "values": {
                "name": f"Retail {suffix}",
                "phone": "9876543222",
                "territory_id": deps["territory_id"],
            },
        },
    )
    created.raise_for_status()
    request_id = created.json()["id"]
    submit = client.post(f"/api/master-requests/{request_id}/submit", headers=requester_headers)
    submit.raise_for_status()

    team_list = client.get("/api/admin/master-requests", headers=manager_headers)
    team_list.raise_for_status()
    ids = {item["id"] for item in team_list.json()["items"]}
    assert request_id in ids

    recommend = client.post(f"/api/admin/master-requests/{request_id}/recommend", headers=manager_headers)
    recommend.raise_for_status()
    assert recommend.json()["request"]["status"] == MasterRequestStatus.UNDER_REVIEW.value

    rejected = client.post(
        f"/api/admin/master-requests/{request_id}/reject",
        headers=admin_headers,
        json={"reason": "Please attach correct GST details"},
    )
    rejected.raise_for_status()
    assert rejected.json()["request"]["status"] == MasterRequestStatus.REJECTED.value

    async def _assertions():
        async for db in get_db():
            notifications = list(
                (
                    await db.scalars(
                        select(Notification).where(
                            Notification.company_id == admin.company_id,
                            Notification.entity_type == "master_request",
                            Notification.entity_id == request_id,
                            Notification.recipient_user_id == requester.id,
                        )
                    )
                ).all()
            )
            assert any(item.type == "master_request_rejected" for item in notifications)

            actions = list(
                (
                    await db.scalars(
                        select(AuditLog.action).where(
                            AuditLog.company_id == admin.company_id,
                            AuditLog.entity_type == "master_request",
                            AuditLog.entity_id == request_id,
                        )
                    )
                ).all()
            )
            assert "master_request.recommended" in actions
            assert "master_request.rejected" in actions

    _db_run(_assertions())


def test_master_request_duplicate_check_and_merge_existing_master():
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_doctor_request_dependencies(admin.company_id))
    suffix = uuid4().hex[:8].lower()
    requester = _db_run(
        _create_user(
            company_id=admin.company_id,
            role_code=RoleCode.FIELD_STAFF.value,
            name=f"Merge User {suffix}",
            email=f"merge-{suffix}@example.com",
            password="secret123",
        )
    )
    requester_headers = _login(requester.email, "secret123")
    admin_headers = _login("admin@rcpa.local", "admin123")

    async def _seed_existing():
        async for db in get_db():
            retailer = Retailer(
                company_id=admin.company_id,
                name=f"Merge Retail {suffix}",
                normalized_name=f"merge retail {suffix}",
                territory_id=deps["territory_id"],
                phone="9876543333",
            )
            db.add(retailer)
            await db.commit()
            await db.refresh(retailer)
            return retailer

    existing = _db_run(_seed_existing())

    dup = client.post(
        "/api/master-requests/duplicate-check",
        headers=requester_headers,
        json={
            "master_type": "retailer",
            "values": {
                "name": f"Merge Retail {suffix}",
                "phone": "9876543333",
                "territory_id": deps["territory_id"],
            },
        },
    )
    dup.raise_for_status()
    assert dup.json()["matches"]

    created = client.post(
        "/api/master-requests",
        headers=requester_headers,
        json={
            "master_type": "retailer",
            "values": {
                "name": f"Merge Retail {suffix}",
                "phone": "9876543333",
                "territory_id": deps["territory_id"],
            },
        },
    )
    created.raise_for_status()
    request_id = created.json()["id"]
    client.post(f"/api/master-requests/{request_id}/submit", headers=requester_headers).raise_for_status()
    client.post(
        f"/api/admin/master-requests/{request_id}/start-review",
        headers=admin_headers,
        json={},
    ).raise_for_status()

    merged = client.post(
        f"/api/admin/master-requests/{request_id}/merge",
        headers=admin_headers,
            json={"existing_master_id": str(existing.id), "comment": "Merged into official retailer"},
    )
    merged.raise_for_status()
    assert merged.json()["request"]["status"] == MasterRequestStatus.MERGED.value
    assert merged.json()["request"]["created_master_id"] == str(existing.id)


def test_master_request_company_isolation_and_approval_rollback_on_duplicate():
    admin = _db_run(_admin_user())
    deps = _db_run(_seed_doctor_request_dependencies(admin.company_id))
    suffix = uuid4().hex[:8].lower()
    requester = _db_run(
        _create_user(
            company_id=admin.company_id,
            role_code=RoleCode.FIELD_STAFF.value,
            name=f"Rollback User {suffix}",
            email=f"rollback-{suffix}@example.com",
            password="secret123",
        )
    )
    requester_headers = _login(requester.email, "secret123")
    admin_headers = _login("admin@rcpa.local", "admin123")

    registration_number = f"ROLL-{suffix.upper()}"

    async def _existing_doctor():
        async for db in get_db():
            doctor = Doctor(
                company_id=admin.company_id,
                doctor_code=f"DOC-RB-{suffix[:4].upper()}",
                name=f"Doctor Rollback {suffix}",
                normalized_name=f"doctor rollback {suffix}",
                phone="9876543444",
                registration_number=registration_number,
                territory_id=deps["territory_id"],
            )
            db.add(doctor)
            await db.commit()
            return

    _db_run(_existing_doctor())
    before_count = _db_run(_count_doctors(admin.company_id, registration_number=registration_number))

    created = client.post(
        "/api/master-requests",
        headers=requester_headers,
        json={
            "master_type": "doctor",
            "values": {
                "name": f"Doctor Rollback {suffix}",
                "phone": "9876543444",
                "registration_number": registration_number,
                "territory_id": deps["territory_id"],
                "hospital_id": deps["hospital_id"],
                "speciality_id": deps["speciality_id"],
                "degree_id": deps["degree_id"],
            },
        },
    )
    created.raise_for_status()
    request_id = created.json()["id"]
    client.post(f"/api/master-requests/{request_id}/submit", headers=requester_headers).raise_for_status()
    client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=admin_headers, json={}).raise_for_status()

    approve = client.post(f"/api/admin/master-requests/{request_id}/approve", headers=admin_headers)
    assert approve.status_code == 409

    after_count = _db_run(_count_doctors(admin.company_id, registration_number=registration_number))
    assert after_count == before_count

    async def _seed_other_company_request() -> str:
        async for db in get_db():
            template_role = await db.scalar(select(Role).where(Role.company_id == admin.company_id, Role.code == RoleCode.ADMIN.value))
            assert template_role is not None
            company = Company(name=f"Other Co {suffix}", code=f"OTHER-{suffix.upper()}")
            db.add(company)
            await db.flush()
            other_role = Role(company_id=company.id, name="Admin", code=RoleCode.ADMIN.value)
            other_role.permissions = list(template_role.permissions)
            db.add(other_role)
            await db.flush()
            user = User(
                company_id=company.id,
                role_id=other_role.id,
                name="Other Admin",
                email=f"other-admin-{suffix}@example.com",
                phone="9999999998",
                hashed_password=hash_password("secret123"),
            )
            db.add(user)
            await db.flush()
            request_row = MasterRequest(
                company_id=company.id,
                requester_user_id=user.id,
                master_type=MasterRequestType.TERRITORY.value,
                status=MasterRequestStatus.DRAFT.value,
                requested_name="Other Territory",
                normalized_name="other territory",
            )
            db.add(request_row)
            await db.flush()
            db.add(
                MasterRequestValue(
                    company_id=company.id,
                    master_request_id=request_row.id,
                    field_key="name",
                    field_label="Name",
                    value_text="Other Territory",
                    sort_order=0,
                )
            )
            await db.commit()
            return str(request_row.id)
        raise AssertionError("Database unavailable")

    other_request_id = _db_run(_seed_other_company_request())
    hidden = client.get(f"/api/admin/master-requests/{other_request_id}", headers=admin_headers)
    assert hidden.status_code == 404




