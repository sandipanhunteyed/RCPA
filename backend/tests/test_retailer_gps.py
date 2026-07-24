from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.models.beat import Beat
from app.models.master import Territory
from app.models.user import Company, User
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


async def _seed_beat(company_id, territory_id) -> str:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        beat = Beat(company_id=company_id, territory_id=territory_id, name=f"Beat {suffix}")
        db.add(beat)
        await db.commit()
        await db.refresh(beat)
        return str(beat.id)
    raise AssertionError("Database session unavailable")


async def _seed_foreign_beat() -> str:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        other_company = Company(name=f"Other Co {suffix}", code=f"OTC{suffix}")
        db.add(other_company)
        await db.flush()
        territory = Territory(company_id=other_company.id, name=f"Foreign Territory {suffix}", area=f"Area {suffix}")
        db.add(territory)
        await db.flush()
        beat = Beat(company_id=other_company.id, territory_id=territory.id, name=f"Foreign Beat {suffix}")
        db.add(beat)
        await db.commit()
        await db.refresh(beat)
        return str(beat.id)
    raise AssertionError("Database session unavailable")


def _create_retailer(headers: dict[str, str], **overrides) -> dict:
    payload = {"name": f"Retailer {uuid4().hex[:6].upper()}"}
    payload.update(overrides)
    return client.post("/api/retailers", headers=headers, json=payload)


def test_retailer_read_exposes_gps_fields_defaulted_and_unverified():
    headers = _login()
    response = _create_retailer(headers)
    response.raise_for_status()
    body = response.json()
    assert body["latitude"] is None
    assert body["longitude"] is None
    assert body["location_accuracy_meters"] is None
    assert body["location_source"] is None
    assert body["location_captured_at"] is None
    assert body["location_captured_by"] is None
    assert body["location_verification_status"] == "unverified"


def test_retailer_create_accepts_city_district_state_and_beat():
    headers = _login()
    admin = _db_run(_admin_user())
    territory_id = _db_run(_seed_territory(admin.company_id))
    beat_id = _db_run(_seed_beat(admin.company_id, territory_id))

    response = _create_retailer(headers, city="Patna", district="Patna", state="Bihar", beat_id=beat_id)
    response.raise_for_status()
    body = response.json()
    assert body["city"] == "Patna"
    assert body["district"] == "Patna"
    assert body["state"] == "Bihar"
    assert body["beat_id"] == beat_id


def test_retailer_rejects_beat_from_another_company():
    headers = _login()
    foreign_beat_id = _db_run(_seed_foreign_beat())
    response = _create_retailer(headers, beat_id=foreign_beat_id)
    assert response.status_code == 404


def test_retailer_rejects_unknown_beat():
    headers = _login()
    response = _create_retailer(headers, beat_id=str(uuid4()))
    assert response.status_code == 404


def test_normal_retailer_update_cannot_set_gps_fields():
    headers = _login()
    created = _create_retailer(headers)
    created.raise_for_status()
    retailer_id = created.json()["id"]

    updated = client.patch(
        f"/api/retailers/{retailer_id}",
        headers=headers,
        json={"contact_person": "Ramesh", "latitude": 12.9716, "longitude": 77.5946, "location_verification_status": "gps_verified"},
    )
    updated.raise_for_status()
    body = updated.json()
    assert body["contact_person"] == "Ramesh"
    assert body["latitude"] is None
    assert body["longitude"] is None
    assert body["location_verification_status"] == "unverified"


def test_existing_retailer_list_api_still_works():
    headers = _login()
    listing = client.get("/api/retailers?size=5", headers=headers)
    listing.raise_for_status()
    body = listing.json()
    assert "items" in body and "total" in body
