from __future__ import annotations

import asyncio
import re
from datetime import datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.master import Competitor, Doctor, Product, Retailer, Territory
from app.models.user import Company, Role, RoleCode, User
from app.models.workforce import EmployeeTerritoryAssignment
from app.services import geo_service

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


async def _seed_territory(company_id) -> Territory:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        territory = Territory(company_id=company_id, name=f"Territory {suffix}", area=f"Area {suffix}")
        db.add(territory)
        await db.commit()
        await db.refresh(territory)
        return territory
    raise AssertionError("no session")


async def _seed_beat(company_id, territory_id) -> Beat:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        beat = Beat(company_id=company_id, territory_id=territory_id, name=f"Beat {suffix}")
        db.add(beat)
        await db.commit()
        await db.refresh(beat)
        return beat
    raise AssertionError("no session")


async def _seed_retailer(company_id, *, territory_id=None, beat_id=None, latitude=None, longitude=None) -> Retailer:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        retailer = Retailer(
            company_id=company_id,
            name=f"Retailer {suffix}",
            normalized_name=f"retailer {suffix}".lower(),
            territory_id=territory_id,
            beat_id=beat_id,
            latitude=latitude,
            longitude=longitude,
        )
        db.add(retailer)
        await db.commit()
        await db.refresh(retailer)
        return retailer
    raise AssertionError("no session")


async def _seed_product(company_id) -> Product:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        product = Product(company_id=company_id, name=f"Product {suffix}", sku=f"SKU-{suffix}")
        db.add(product)
        await db.commit()
        await db.refresh(product)
        return product
    raise AssertionError("no session")


async def _seed_competitor(company_id) -> Competitor:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        competitor = Competitor(company_id=company_id, name=f"Competitor {suffix}")
        db.add(competitor)
        await db.commit()
        await db.refresh(competitor)
        return competitor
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


async def _seed_practice_location(company_id, doctor_id) -> DoctorPracticeLocation:
    async for db in get_db():
        location = DoctorPracticeLocation(company_id=company_id, doctor_id=doctor_id, location_type="clinic", clinic_name="Test Clinic")
        db.add(location)
        await db.commit()
        await db.refresh(location)
        return location
    raise AssertionError("no session")


async def _seed_foreign_retailer() -> Retailer:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        other_company = Company(name=f"Other Co {suffix}", code=f"OVC{suffix}")
        db.add(other_company)
        await db.flush()
        retailer = Retailer(company_id=other_company.id, name=f"Foreign Retailer {suffix}", normalized_name=f"foreign retailer {suffix}".lower())
        db.add(retailer)
        await db.commit()
        await db.refresh(retailer)
        return retailer
    raise AssertionError("no session")


async def _create_field_staff_user(company_id, *, territory_id=None, manager_id=None) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.FIELD_STAFF.value))
        assert role is not None
        suffix = uuid4().hex[:8].upper()
        email = f"mr-{suffix.lower()}@example.com"
        user = User(company_id=company_id, role_id=role.id, name=f"MR {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123"), territory_id=territory_id, manager_id=manager_id)
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": email, "password": "secret123"}
    raise AssertionError("no session")


async def _create_manager_user(company_id) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.MANAGER.value))
        assert role is not None
        suffix = uuid4().hex[:8].upper()
        email = f"mgr-{suffix.lower()}@example.com"
        user = User(company_id=company_id, role_id=role.id, name=f"Manager {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123"))
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return {"id": str(user.id), "email": email, "password": "secret123"}
    raise AssertionError("no session")


async def _grant_territory_assignment(company_id, user_id, territory_id) -> None:
    async for db in get_db():
        db.add(
            EmployeeTerritoryAssignment(
                company_id=company_id,
                user_id=user_id,
                territory_id=territory_id,
                effective_from=datetime.now(tz=ZoneInfo("UTC")),
                is_primary=False,
                is_active=True,
            )
        )
        await db.commit()
        return
    raise AssertionError("no session")


def _create_visit(headers, retailer_id, territory_id, **overrides) -> dict:
    payload = {"retailer_id": retailer_id, "territory_id": territory_id, "visit_date": "2026-07-24"}
    payload.update(overrides)
    return client.post("/api/retailer-visits", headers=headers, json=payload)


def test_list_visits_search_filters_by_reference_or_retailer_name():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    other_retailer = _db_run(_seed_retailer(admin.company_id))

    created = _create_visit(headers, str(retailer.id), str(territory.id)).json()
    _create_visit(headers, str(other_retailer.id), str(territory.id)).raise_for_status()

    by_reference = client.get("/api/retailer-visits", headers=headers, params={"search": created["visit_reference"]})
    by_reference.raise_for_status()
    ids = {item["id"] for item in by_reference.json()["items"]}
    assert ids == {created["id"]}

    by_retailer_name = client.get("/api/retailer-visits", headers=headers, params={"search": retailer.name})
    by_retailer_name.raise_for_status()
    ids = {item["id"] for item in by_retailer_name.json()["items"]}
    assert created["id"] in ids
    assert all(item["retailer_id"] == str(retailer.id) for item in by_retailer_name.json()["items"] if item["id"] == created["id"])


def test_visit_draft_creation_succeeds_and_defaults_mr_to_current_user():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))

    response = _create_visit(headers, str(retailer.id), str(territory.id))
    response.raise_for_status()
    body = response.json()
    assert body["status"] == "draft"
    assert body["mr_user_id"] == str(admin.id)
    assert body["products"] == []
    assert body["competitors"] == []


def test_visit_reference_is_server_generated_unique_and_ignores_client_value():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))

    first = _create_visit(headers, str(retailer.id), str(territory.id), visit_reference="RV-FORGED-00001")
    first.raise_for_status()
    second = _create_visit(headers, str(retailer.id), str(territory.id))
    second.raise_for_status()

    ref1 = first.json()["visit_reference"]
    ref2 = second.json()["visit_reference"]
    assert ref1 != ref2
    assert ref1 != "RV-FORGED-00001"
    assert re.match(r"^RV-\d{6}-\d{5}", ref1)


def test_visit_rejects_cross_company_retailer():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    foreign_retailer = _db_run(_seed_foreign_retailer())

    response = _create_visit(headers, str(foreign_retailer.id), str(territory.id))
    assert response.status_code == 404


def test_beat_must_belong_to_selected_territory():
    headers = _login()
    admin = _db_run(_admin_user())
    territory_a = _db_run(_seed_territory(admin.company_id))
    territory_b = _db_run(_seed_territory(admin.company_id))
    beat_b = _db_run(_seed_beat(admin.company_id, territory_b.id))
    retailer = _db_run(_seed_retailer(admin.company_id))

    response = _create_visit(headers, str(retailer.id), str(territory_a.id), beat_id=str(beat_b.id))
    assert response.status_code == 422


def test_visit_rejects_territory_contradicting_retailer_master():
    headers = _login()
    admin = _db_run(_admin_user())
    retailer_territory = _db_run(_seed_territory(admin.company_id))
    other_territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id, territory_id=retailer_territory.id))

    response = _create_visit(headers, str(retailer.id), str(other_territory.id))
    assert response.status_code == 422


def test_field_staff_cannot_create_visit_outside_assigned_territory():
    admin = _db_run(_admin_user())
    territory_assigned = _db_run(_seed_territory(admin.company_id))
    territory_other = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=territory_assigned.id))
    mr_headers = _login(mr["email"], mr["password"])

    denied = _create_visit(mr_headers, str(retailer.id), str(territory_other.id))
    assert denied.status_code == 403

    allowed = _create_visit(mr_headers, str(retailer.id), str(territory_assigned.id))
    allowed.raise_for_status()
    assert allowed.json()["mr_user_id"] == mr["id"]


def test_field_staff_can_create_visit_via_active_territory_assignment():
    admin = _db_run(_admin_user())
    home_territory = _db_run(_seed_territory(admin.company_id))
    secondary_territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=home_territory.id))
    _db_run(_grant_territory_assignment(admin.company_id, mr["id"], secondary_territory.id))
    mr_headers = _login(mr["email"], mr["password"])

    response = _create_visit(mr_headers, str(retailer.id), str(secondary_territory.id))
    response.raise_for_status()


def test_field_staff_cannot_create_visit_for_someone_else():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=territory.id))
    other_mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=territory.id))
    mr_headers = _login(mr["email"], mr["password"])

    response = _create_visit(mr_headers, str(retailer.id), str(territory.id), mr_user_id=other_mr["id"])
    assert response.status_code == 403


def test_product_child_create_update_delete():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    created = client.post(f"/api/retailer-visits/{visit['id']}/products", headers=headers, json={"product_id": str(product.id), "current_stock_qty": 10})
    created.raise_for_status()
    row = created.json()
    assert row["row_order"] == 1

    updated = client.patch(f"/api/retailer-visits/{visit['id']}/products/{row['id']}", headers=headers, json={"current_stock_qty": 25})
    updated.raise_for_status()
    assert float(updated.json()["current_stock_qty"]) == 25.0

    deleted = client.delete(f"/api/retailer-visits/{visit['id']}/products/{row['id']}", headers=headers)
    deleted.raise_for_status()

    detail = client.get(f"/api/retailer-visits/{visit['id']}", headers=headers).json()
    assert detail["products"] == []


def test_product_child_rejects_unknown_product():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    response = client.post(f"/api/retailer-visits/{visit['id']}/products", headers=headers, json={"product_id": str(uuid4())})
    assert response.status_code == 404


def test_competitor_requires_identifying_value():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    missing_identity = client.post(f"/api/retailer-visits/{visit['id']}/competitors", headers=headers, json={"mrp": 50})
    assert missing_identity.status_code == 422

    by_brand_name = client.post(f"/api/retailer-visits/{visit['id']}/competitors", headers=headers, json={"brand_name": "Rival Brand"})
    by_brand_name.raise_for_status()

    competitor = _db_run(_seed_competitor(admin.company_id))
    by_competitor_id = client.post(f"/api/retailer-visits/{visit['id']}/competitors", headers=headers, json={"competitor_product_id": str(competitor.id)})
    by_competitor_id.raise_for_status()


def test_doctor_reference_practice_location_must_belong_to_doctor():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    doctor_a = _db_run(_seed_doctor(admin.company_id))
    doctor_b = _db_run(_seed_doctor(admin.company_id))
    location_of_b = _db_run(_seed_practice_location(admin.company_id, doctor_b.id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    mismatched = client.post(
        f"/api/retailer-visits/{visit['id']}/doctor-references",
        headers=headers,
        json={"doctor_id": str(doctor_a.id), "practice_location_id": str(location_of_b.id)},
    )
    assert mismatched.status_code == 422

    valid = client.post(f"/api/retailer-visits/{visit['id']}/doctor-references", headers=headers, json={"doctor_id": str(doctor_a.id)})
    valid.raise_for_status()


def test_prescription_requires_product_or_competitor_and_controlled_period_type():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    doctor = _db_run(_seed_doctor(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    missing_identity = client.post(
        f"/api/retailer-visits/{visit['id']}/prescriptions",
        headers=headers,
        json={"doctor_id": str(doctor.id), "estimated_prescription_count": 5, "period_type": "weekly"},
    )
    assert missing_identity.status_code == 422

    bad_period = client.post(
        f"/api/retailer-visits/{visit['id']}/prescriptions",
        headers=headers,
        json={"doctor_id": str(doctor.id), "product_id": str(product.id), "estimated_prescription_count": 5, "period_type": "yearly"},
    )
    assert bad_period.status_code == 422

    negative_count = client.post(
        f"/api/retailer-visits/{visit['id']}/prescriptions",
        headers=headers,
        json={"doctor_id": str(doctor.id), "product_id": str(product.id), "estimated_prescription_count": -1, "period_type": "weekly"},
    )
    assert negative_count.status_code == 422

    valid = client.post(
        f"/api/retailer-visits/{visit['id']}/prescriptions",
        headers=headers,
        json={"doctor_id": str(doctor.id), "product_id": str(product.id), "estimated_prescription_count": 5, "period_type": "weekly", "confidence_level": "high"},
    )
    valid.raise_for_status()


def test_check_in_rejects_invalid_coordinates():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    response = client.post(
        f"/api/retailer-visits/{visit['id']}/check-in",
        headers=headers,
        json={"latitude": 999, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"},
    )
    assert response.status_code == 422


def test_check_in_computes_haversine_distance_server_side_and_ignores_forged_distance():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id, latitude="12.971600", longitude="77.594600"))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    check_in_lat, check_in_lng = 13.0827, 80.2707  # Chennai -- known distance from Bengaluru
    response = client.post(
        f"/api/retailer-visits/{visit['id']}/check-in",
        headers=headers,
        json={"latitude": check_in_lat, "longitude": check_in_lng, "accuracy_meters": 12.5, "location_source": "gps", "permission_state": "granted", "retailer_distance_meters": 1},
    )
    response.raise_for_status()
    body = response.json()
    assert body["status"] == "checked_in"
    expected = geo_service.haversine_distance_meters(check_in_lat, check_in_lng, 12.9716, 77.5946)
    assert abs(float(body["retailer_distance_meters"]) - expected) < 1.0
    # a forged client "distance" was never a recognized field and must not have been trusted
    assert float(body["retailer_distance_meters"]) != 1.0


def test_check_in_and_check_out_persist_independently():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()

    client.post(
        f"/api/retailer-visits/{visit['id']}/check-in",
        headers=headers,
        json={"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"},
    ).raise_for_status()

    checkout = client.post(
        f"/api/retailer-visits/{visit['id']}/check-out",
        headers=headers,
        json={"latitude": 12.95, "longitude": 77.55, "accuracy_meters": 20, "location_source": "network", "permission_state": "granted"},
    )
    checkout.raise_for_status()
    body = checkout.json()
    assert float(body["check_in_latitude"]) == 12.9
    assert float(body["check_out_latitude"]) == 12.95
    assert body["check_in_location_source"] == "gps"
    assert body["check_out_location_source"] == "network"


def test_full_legal_lifecycle_transitions():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()
    visit_id = visit["id"]

    client.post(
        f"/api/retailer-visits/{visit_id}/check-in",
        headers=headers,
        json={"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"},
    ).raise_for_status()

    started = client.post(f"/api/retailer-visits/{visit_id}/start", headers=headers)
    started.raise_for_status()
    assert started.json()["status"] == "in_progress"

    updated = client.patch(f"/api/retailer-visits/{visit_id}", headers=headers, json={"remarks": "Good visit, retailer interested in new scheme"})
    updated.raise_for_status()

    submitted = client.post(f"/api/retailer-visits/{visit_id}/submit", headers=headers)
    submitted.raise_for_status()
    assert submitted.json()["status"] == "submitted"
    assert submitted.json()["completed_at"] is not None


def test_illegal_lifecycle_transitions_are_rejected():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id)).json()
    visit_id = visit["id"]

    # cannot start before check-in (field staff/manager restriction doesn't apply -- admin is elevated,
    # so exercise the illegal transition via double check-in instead)
    client.post(
        f"/api/retailer-visits/{visit_id}/check-in",
        headers=headers,
        json={"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"},
    ).raise_for_status()

    second_check_in = client.post(
        f"/api/retailer-visits/{visit_id}/check-in",
        headers=headers,
        json={"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"},
    )
    assert second_check_in.status_code == 422

    submit_without_content = client.post(f"/api/retailer-visits/{visit_id}/submit", headers=headers)
    assert submit_without_content.status_code == 422


def test_submitted_visit_locks_ordinary_editing():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id), remarks="Outcome notes").json()
    visit_id = visit["id"]
    client.post(f"/api/retailer-visits/{visit_id}/submit", headers=headers).raise_for_status()

    patch_after_submit = client.patch(f"/api/retailer-visits/{visit_id}", headers=headers, json={"remarks": "trying to edit"})
    assert patch_after_submit.status_code == 422

    check_in_after_submit = client.post(
        f"/api/retailer-visits/{visit_id}/check-in",
        headers=headers,
        json={"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"},
    )
    assert check_in_after_submit.status_code == 422


def test_child_row_create_blocked_after_submission():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id), remarks="Outcome notes").json()
    visit_id = visit["id"]
    client.post(f"/api/retailer-visits/{visit_id}/submit", headers=headers).raise_for_status()

    blocked = client.post(f"/api/retailer-visits/{visit_id}/products", headers=headers, json={"product_id": str(product.id)})
    assert blocked.status_code == 422


def test_cancellation_requires_reason_and_preserves_data():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id), contact_person="Ramesh").json()
    visit_id = visit["id"]
    client.post(f"/api/retailer-visits/{visit_id}/products", headers=headers, json={"product_id": str(product.id), "current_stock_qty": 5}).raise_for_status()

    missing_reason = client.post(f"/api/retailer-visits/{visit_id}/cancel", headers=headers, json={"reason": ""})
    assert missing_reason.status_code == 422

    cancelled = client.post(f"/api/retailer-visits/{visit_id}/cancel", headers=headers, json={"reason": "Retailer was closed"})
    cancelled.raise_for_status()
    assert cancelled.json()["status"] == "cancelled"

    detail = client.get(f"/api/retailer-visits/{visit_id}", headers=headers).json()
    assert detail["contact_person"] == "Ramesh"
    assert len(detail["products"]) == 1

    cancel_again = client.post(f"/api/retailer-visits/{visit_id}/cancel", headers=headers, json={"reason": "again"})
    assert cancel_again.status_code == 422


def test_audit_events_are_recorded_for_lifecycle_actions():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id), remarks="Outcome").json()
    visit_id = visit["id"]
    client.post(f"/api/retailer-visits/{visit_id}/submit", headers=headers).raise_for_status()

    audit_log = client.get(f"/api/retailer-visits/{visit_id}/audit", headers=headers)
    audit_log.raise_for_status()
    actions = {item["action"] for item in audit_log.json()["items"]}
    assert "retailer_visit.created" in actions
    assert "retailer_visit.submitted" in actions


def test_submission_notifies_manager():
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    manager = _db_run(_create_manager_user(admin.company_id))
    mr = _db_run(_create_field_staff_user(admin.company_id, territory_id=territory.id, manager_id=manager["id"]))
    mr_headers = _login(mr["email"], mr["password"])
    manager_headers = _login(manager["email"], manager["password"])

    before = client.get("/api/notifications/unread-count", headers=manager_headers)
    before.raise_for_status()
    before_count = before.json()["count"]

    visit = _create_visit(mr_headers, str(retailer.id), str(territory.id), remarks="Outcome").json()
    client.post(f"/api/retailer-visits/{visit['id']}/submit", headers=mr_headers).raise_for_status()

    after = client.get("/api/notifications/unread-count", headers=manager_headers)
    after.raise_for_status()
    assert after.json()["count"] > before_count


def test_legacy_survey_api_still_works():
    headers = _login()
    templates = client.get("/api/survey-templates?size=5", headers=headers)
    templates.raise_for_status()
    entries = client.get("/api/survey-entries?size=5", headers=headers)
    entries.raise_for_status()
    assert "items" in templates.json()
    assert "items" in entries.json()
