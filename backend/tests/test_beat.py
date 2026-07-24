from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.models.master import Territory
from app.models.user import Company, Role, RoleCode, User
from app.main import app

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


async def _seed_territory(company_id) -> str:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        territory = Territory(company_id=company_id, name=f"Territory {suffix}", area=f"Area {suffix}")
        db.add(territory)
        await db.commit()
        await db.refresh(territory)
        return str(territory.id)
    raise AssertionError("Database session unavailable")


async def _seed_foreign_territory() -> str:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        other_company = Company(name=f"Other Co {suffix}", code=f"OTB{suffix}")
        db.add(other_company)
        await db.flush()
        territory = Territory(company_id=other_company.id, name=f"Foreign Territory {suffix}", area=f"Area {suffix}")
        db.add(territory)
        await db.commit()
        await db.refresh(territory)
        return str(territory.id)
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


def _create_beat(headers: dict[str, str], territory_id: str, **overrides) -> dict:
    payload = {"territory_id": territory_id, "name": f"Beat {uuid4().hex[:6].upper()}", "is_active": True}
    payload.update(overrides)
    return client.post("/api/beats", headers=headers, json=payload)


def test_beat_create_and_list_is_company_scoped():
    headers = _login()
    admin = _db_run(_admin_user())
    territory_id = _db_run(_seed_territory(admin.company_id))

    response = _create_beat(headers, territory_id, name="North Loop")
    response.raise_for_status()
    body = response.json()
    assert body["territory_id"] == territory_id
    assert body["company_id"] == str(admin.company_id)

    listing = client.get("/api/beats?size=200", headers=headers)
    listing.raise_for_status()
    ids = {item["id"] for item in listing.json()["items"]}
    assert body["id"] in ids


def test_beat_name_unique_within_territory_but_not_across_territories():
    headers = _login()
    admin = _db_run(_admin_user())
    territory_a = _db_run(_seed_territory(admin.company_id))
    territory_b = _db_run(_seed_territory(admin.company_id))

    first = _create_beat(headers, territory_a, name="Market Loop")
    first.raise_for_status()

    duplicate = _create_beat(headers, territory_a, name="Market Loop")
    assert duplicate.status_code == 409

    different_territory = _create_beat(headers, territory_b, name="Market Loop")
    assert different_territory.status_code == 200


def test_beat_rejects_unknown_territory():
    headers = _login()
    response = _create_beat(headers, str(uuid4()))
    assert response.status_code == 404


def test_beat_rejects_territory_from_another_company():
    headers = _login()
    foreign_territory_id = _db_run(_seed_foreign_territory())
    response = _create_beat(headers, foreign_territory_id)
    assert response.status_code == 404


def test_field_staff_cannot_create_beat():
    admin = _db_run(_admin_user())
    territory_id = _db_run(_seed_territory(admin.company_id))
    credentials = _db_run(_create_field_staff_user(admin.company_id))
    field_headers = _login(credentials["email"], credentials["password"])
    response = _create_beat(field_headers, territory_id)
    assert response.status_code == 403


def test_beat_crud_does_not_send_notifications():
    headers = _login()
    admin = _db_run(_admin_user())
    territory_id = _db_run(_seed_territory(admin.company_id))

    before = client.get("/api/notifications/unread-count", headers=headers)
    before.raise_for_status()
    before_count = before.json()["count"] if isinstance(before.json(), dict) else before.json()

    created = _create_beat(headers, territory_id)
    created.raise_for_status()

    after = client.get("/api/notifications/unread-count", headers=headers)
    after.raise_for_status()
    after_count = after.json()["count"] if isinstance(after.json(), dict) else after.json()
    assert after_count == before_count


def test_existing_territory_api_still_exposes_legacy_beat_text_field():
    headers = _login()
    listing = client.get("/api/territories?size=5", headers=headers)
    listing.raise_for_status()
    body = listing.json()
    assert "items" in body
    if body["items"]:
        assert "beat" in body["items"][0]
