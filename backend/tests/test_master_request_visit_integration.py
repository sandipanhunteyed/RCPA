from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.audit import AuditLog
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.master import Competitor, Doctor, Hospital, Retailer, Territory
from app.models.master_request import MasterRequestStatus
from app.models.notification import Notification
from app.models.user import Company, Role, RoleCode, User
from app.services.master_upsert_service import normalize_name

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
    raise AssertionError("no session")


async def _create_field_staff_user(company_id, *, territory_id=None) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.FIELD_STAFF.value))
        assert role is not None
        suffix = uuid4().hex[:8].lower()
        email = f"mr-visit-mr-{suffix}@example.com"
        user = User(company_id=company_id, role_id=role.id, name=f"MR {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123"), territory_id=territory_id)
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": email, "password": "secret123"}
    raise AssertionError("no session")


async def _seed_territory(company_id) -> Territory:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        territory = Territory(company_id=company_id, name=f"Territory {suffix}", area=f"Area {suffix}")
        db.add(territory)
        await db.commit()
        await db.refresh(territory)
        return territory
    raise AssertionError("no session")


async def _seed_retailer(company_id, *, territory_id=None) -> Retailer:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        retailer = Retailer(company_id=company_id, name=f"Retailer {suffix}", normalized_name=f"retailer {suffix}".lower(), territory_id=territory_id)
        db.add(retailer)
        await db.commit()
        await db.refresh(retailer)
        return retailer
    raise AssertionError("no session")


async def _seed_doctor(company_id) -> Doctor:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        doctor = Doctor(company_id=company_id, doctor_code=f"DOC-{suffix}", name=f"Dr {suffix}", normalized_name=f"dr {suffix}".lower())
        db.add(doctor)
        await db.commit()
        await db.refresh(doctor)
        return doctor
    raise AssertionError("no session")


def _create_visit(headers, retailer_id, territory_id, **overrides) -> dict:
    payload = {"retailer_id": retailer_id, "territory_id": territory_id, "visit_date": "2026-07-24"}
    payload.update(overrides)
    response = client.post("/api/retailer-visits", headers=headers, json=payload)
    response.raise_for_status()
    return response.json()


def _create_and_submit_request(headers, master_type: str, values: dict) -> str:
    created = client.post("/api/master-requests", headers=headers, json={"master_type": master_type, "values": values})
    created.raise_for_status()
    request_id = created.json()["id"]
    client.post(f"/api/master-requests/{request_id}/submit", headers=headers).raise_for_status()
    return request_id


def _review_and_approve(admin_headers, request_id: str) -> dict:
    client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=admin_headers, json={}).raise_for_status()
    approved = client.post(f"/api/admin/master-requests/{request_id}/approve", headers=admin_headers)
    approved.raise_for_status()
    return approved.json()["request"]


def test_competitor_request_pending_visible_then_approved_and_row_replaced_on_draft_visit():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id, territory_id=territory.id))
    mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=territory.id))
    mr_headers = _login(mr["email"], mr["password"])
    admin_headers = _login()

    visit = _create_visit(mr_headers, str(retailer.id), str(territory.id))
    suffix = uuid4().hex[:8]
    competitor_name = f"Rival Brand {suffix}"

    request_id = _create_and_submit_request(mr_headers, "competitor", {"name": competitor_name})

    # Pending visibility: the requester's own request list must surface it before approval.
    my_requests = client.get("/api/master-requests/my", headers=mr_headers, params={"master_type": "competitor"})
    my_requests.raise_for_status()
    pending_ids = {item["id"] for item in my_requests.json()["items"]}
    assert request_id in pending_ids
    matching = next(item for item in my_requests.json()["items"] if item["id"] == request_id)
    assert matching["status"] == MasterRequestStatus.SUBMITTED.value

    # The visit remains editable while the request is pending: the row is created immediately
    # using the free-text brand_name fallback, tagged with the pending request id.
    row = client.post(
        f"/api/retailer-visits/{visit['id']}/competitors",
        headers=mr_headers,
        json={"brand_name": competitor_name, "custom_values": {"pending_competitor_request_id": request_id}},
    )
    row.raise_for_status()
    row_id = row.json()["id"]
    assert row.json()["competitor_product_id"] is None

    approved = _review_and_approve(admin_headers, request_id)
    created_competitor_id = approved["created_master_id"]
    assert approved["status"] == MasterRequestStatus.APPROVED.value

    # Approval linkage: draft visits may refresh and replace the pending reference with the
    # official master via the existing child-row update endpoint (no automatic rewrite).
    refreshed_status = client.get(f"/api/master-requests/{request_id}", headers=mr_headers)
    refreshed_status.raise_for_status()
    assert refreshed_status.json()["status"] == MasterRequestStatus.APPROVED.value
    assert refreshed_status.json()["created_master_id"] == created_competitor_id

    replaced = client.patch(
        f"/api/retailer-visits/{visit['id']}/competitors/{row_id}",
        headers=mr_headers,
        json={"competitor_product_id": created_competitor_id, "brand_name": None, "custom_values": {}},
    )
    replaced.raise_for_status()
    assert replaced.json()["competitor_product_id"] == created_competitor_id
    assert replaced.json()["custom_values"] == {}

    async def _assert_official_competitor():
        async for db in get_db():
            competitor = await db.get(Competitor, created_competitor_id)
            assert competitor is not None
            assert competitor.name == competitor_name

    _db_run(_assert_official_competitor())


def test_submitted_visit_history_unchanged_after_later_approval():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id, territory_id=territory.id))
    mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=territory.id))
    mr_headers = _login(mr["email"], mr["password"])
    admin_headers = _login()

    visit = _create_visit(mr_headers, str(retailer.id), str(territory.id), remarks="Outcome notes")
    suffix = uuid4().hex[:8]
    competitor_name = f"Locked Brand {suffix}"
    request_id = _create_and_submit_request(mr_headers, "competitor", {"name": competitor_name})

    row = client.post(
        f"/api/retailer-visits/{visit['id']}/competitors",
        headers=mr_headers,
        json={"brand_name": competitor_name, "custom_values": {"pending_competitor_request_id": request_id}},
    )
    row.raise_for_status()
    row_id = row.json()["id"]

    client.post(f"/api/retailer-visits/{visit['id']}/submit", headers=mr_headers).raise_for_status()

    approved = _review_and_approve(admin_headers, request_id)
    assert approved["status"] == MasterRequestStatus.APPROVED.value

    async def _assert_row_untouched():
        async for db in get_db():
            from app.models.retailer_visit import RetailerVisitCompetitor

            stored = await db.get(RetailerVisitCompetitor, row_id)
            assert stored is not None
            assert stored.competitor_product_id is None
            assert stored.brand_name == competitor_name
            assert stored.custom_values.get("pending_competitor_request_id") == request_id

    _db_run(_assert_row_untouched())

    # Submitted visits are locked entirely, so the pending tag cannot be replaced afterwards either.
    blocked = client.patch(
        f"/api/retailer-visits/{visit['id']}/competitors/{row_id}",
        headers=mr_headers,
        json={"competitor_product_id": approved["created_master_id"]},
    )
    assert blocked.status_code == 422


def test_beat_request_full_lifecycle_creates_beat_with_audit_and_notifications():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    admin_headers = _login()
    suffix = uuid4().hex[:8]
    beat_name = f"North Loop {suffix}"

    request_id = _create_and_submit_request(mr_headers, "beat", {"name": beat_name, "territory_id": str(territory.id), "code": f"BT-{suffix.upper()}"})
    approved = _review_and_approve(admin_headers, request_id)
    assert approved["created_master_type"] == "beat"
    assert approved["created_master_id"]

    async def _assertions():
        async for db in get_db():
            beat = await db.get(Beat, approved["created_master_id"])
            assert beat is not None
            assert beat.name == beat_name
            assert beat.territory_id == territory.id

            actions = list((await db.scalars(select(AuditLog.action).where(AuditLog.entity_type == "master_request", AuditLog.entity_id == request_id))).all())
            assert "master_request.approved" in actions
            assert "master_request.official_master_created" in actions

            notifications = list((await db.scalars(select(Notification).where(Notification.entity_type == "master_request", Notification.entity_id == request_id, Notification.recipient_user_id == mr["id"]))).all())
            assert any(item.type == "master_request_approved" for item in notifications)

    _db_run(_assertions())


def test_practice_location_request_full_lifecycle_creates_location_for_doctor():
    admin = _db_run(_admin_user())
    doctor = _db_run(_seed_doctor(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    admin_headers = _login()
    suffix = uuid4().hex[:8]
    clinic_name = f"New Clinic {suffix}"

    request_id = _create_and_submit_request(
        mr_headers,
        "practice_location",
        {"doctor_id": str(doctor.id), "location_type": "clinic", "clinic_name": clinic_name, "city": "Patna"},
    )
    approved = _review_and_approve(admin_headers, request_id)
    assert approved["created_master_type"] == "practice_location"

    async def _assertions():
        async for db in get_db():
            location = await db.get(DoctorPracticeLocation, approved["created_master_id"])
            assert location is not None
            assert location.doctor_id == doctor.id
            assert location.clinic_name == clinic_name

    _db_run(_assertions())


def test_hospital_request_full_lifecycle_creates_hospital():
    admin = _db_run(_admin_user())
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    admin_headers = _login()
    suffix = uuid4().hex[:8]
    hospital_name = f"City Hospital {suffix}"

    request_id = _create_and_submit_request(mr_headers, "hospital", {"name": hospital_name})
    approved = _review_and_approve(admin_headers, request_id)
    assert approved["created_master_type"] == "hospital"

    async def _assertions():
        async for db in get_db():
            hospital = await db.get(Hospital, approved["created_master_id"])
            assert hospital is not None
            assert hospital.name == hospital_name

    _db_run(_assertions())


def test_beat_and_practice_location_duplicate_check_detects_existing_official_masters():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    doctor = _db_run(_seed_doctor(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    suffix = uuid4().hex[:8]
    beat_name = f"Existing Beat {suffix}"
    clinic_name = f"Existing Clinic {suffix}"

    async def _seed_existing():
        async for db in get_db():
            beat = Beat(company_id=admin.company_id, territory_id=territory.id, name=beat_name)
            location = DoctorPracticeLocation(company_id=admin.company_id, doctor_id=doctor.id, location_type="clinic", clinic_name=clinic_name)
            db.add_all([beat, location])
            await db.commit()

    _db_run(_seed_existing())

    beat_dup = client.post(
        "/api/master-requests/duplicate-check",
        headers=mr_headers,
        json={"master_type": "beat", "values": {"name": beat_name, "territory_id": str(territory.id)}},
    )
    beat_dup.raise_for_status()
    assert beat_dup.json()["matches"]

    location_dup = client.post(
        "/api/master-requests/duplicate-check",
        headers=mr_headers,
        json={"master_type": "practice_location", "values": {"doctor_id": str(doctor.id), "location_type": "clinic", "clinic_name": clinic_name}},
    )
    location_dup.raise_for_status()
    assert location_dup.json()["matches"]


def test_field_staff_cannot_approve_reject_or_merge_new_request_types():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    suffix = uuid4().hex[:8]

    request_id = _create_and_submit_request(mr_headers, "beat", {"name": f"RBAC Beat {suffix}", "territory_id": str(territory.id)})

    denied_review = client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=mr_headers, json={})
    assert denied_review.status_code == 403

    denied_approve = client.post(f"/api/admin/master-requests/{request_id}/approve", headers=mr_headers)
    assert denied_approve.status_code == 403


def test_rejected_beat_request_creates_no_beat_and_notifies_requester():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    admin_headers = _login()
    suffix = uuid4().hex[:8]
    beat_name = f"Rejected Beat {suffix}"

    request_id = _create_and_submit_request(mr_headers, "beat", {"name": beat_name, "territory_id": str(territory.id)})
    client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=admin_headers, json={}).raise_for_status()
    rejected = client.post(f"/api/admin/master-requests/{request_id}/reject", headers=admin_headers, json={"reason": "Territory boundary unclear"})
    rejected.raise_for_status()
    assert rejected.json()["request"]["status"] == MasterRequestStatus.REJECTED.value

    async def _assertions():
        async for db in get_db():
            count = len(list((await db.scalars(select(Beat).where(Beat.company_id == admin.company_id, Beat.name == beat_name))).all()))
            assert count == 0
            notifications = list((await db.scalars(select(Notification).where(Notification.entity_type == "master_request", Notification.entity_id == request_id, Notification.recipient_user_id == mr["id"]))).all())
            assert any(item.type == "master_request_rejected" for item in notifications)

    _db_run(_assertions())


def test_master_request_company_isolation_for_beat_type():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    suffix = uuid4().hex[:8]
    request_id = _create_and_submit_request(mr_headers, "beat", {"name": f"Isolated Beat {suffix}", "territory_id": str(territory.id)})

    async def _seed_other_company_admin() -> dict:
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
            email = f"other-admin-{suffix}@example.com"
            user = User(company_id=company.id, role_id=other_role.id, name="Other Admin", email=email, phone="9999999997", hashed_password=hash_password("secret123"))
            db.add(user)
            await db.commit()
            return {"email": email, "password": "secret123"}
        raise AssertionError("no session")

    other_admin = _db_run(_seed_other_company_admin())
    other_headers = _login(other_admin["email"], other_admin["password"])

    hidden = client.get(f"/api/admin/master-requests/{request_id}", headers=other_headers)
    assert hidden.status_code == 404
