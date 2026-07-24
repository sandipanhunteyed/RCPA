from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.main import app
from app.models.user import User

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


def _create_retailer(headers: dict[str, str]) -> dict:
    payload = {"name": f"Retailer {uuid4().hex[:6].upper()}"}
    response = client.post("/api/retailers", headers=headers, json=payload)
    response.raise_for_status()
    return response.json()


def _request_location_update(headers: dict[str, str], retailer_id: str, **overrides) -> dict:
    payload = {"latitude": 12.9716, "longitude": 77.5946, "location_accuracy_meters": 8.5, "location_source": "gps", "reason": "First visit GPS capture"}
    payload.update(overrides)
    response = client.post(f"/api/retailers/{retailer_id}/location-update-requests", headers=headers, json=payload)
    return response


def _approve(headers: dict[str, str], request_id: str) -> dict:
    review = client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=headers, json={})
    review.raise_for_status()
    approved = client.post(f"/api/admin/master-requests/{request_id}/approve", headers=headers)
    approved.raise_for_status()
    return approved.json()


def test_location_update_request_rejects_bad_coordinates():
    headers = _login()
    retailer = _create_retailer(headers)
    response = _request_location_update(headers, retailer["id"], latitude=999)
    assert response.status_code == 422


def test_location_update_request_rejects_unknown_location_source():
    headers = _login()
    retailer = _create_retailer(headers)
    response = _request_location_update(headers, retailer["id"], location_source="satellite")
    assert response.status_code == 422


def test_location_update_request_for_unknown_retailer_returns_404():
    headers = _login()
    response = _request_location_update(headers, str(uuid4()))
    assert response.status_code == 404


def test_location_update_does_not_change_retailer_until_approved():
    headers = _login()
    retailer = _create_retailer(headers)
    submitted = _request_location_update(headers, retailer["id"])
    submitted.raise_for_status()
    body = submitted.json()
    assert body["request"]["status"] == "submitted"
    assert body["request"]["master_type"] == "retailer_location_update"

    unchanged = client.get(f"/api/retailers/{retailer['id']}", headers=headers)
    unchanged.raise_for_status()
    assert unchanged.json()["latitude"] is None


def test_approving_location_update_writes_retailer_gps_and_notifies_requester():
    headers = _login()
    admin = _db_run(_admin_user())
    retailer = _create_retailer(headers)

    submitted = _request_location_update(headers, retailer["id"], latitude=12.9716, longitude=77.5946, location_accuracy_meters=6, location_source="gps")
    submitted.raise_for_status()
    request_id = submitted.json()["request"]["id"]

    result = _approve(headers, request_id)
    assert result["request"]["status"] == "approved"
    assert result["request"]["created_master_type"] == "retailer"
    assert result["request"]["created_master_id"] == retailer["id"]

    updated = client.get(f"/api/retailers/{retailer['id']}", headers=headers)
    updated.raise_for_status()
    body = updated.json()
    assert float(body["latitude"]) == 12.9716
    assert float(body["longitude"]) == 77.5946
    assert body["location_source"] == "gps"
    assert body["location_verification_status"] == "gps_verified"
    assert body["location_captured_by"] == str(admin.id)
    assert body["location_captured_at"] is not None


def test_manual_source_is_marked_manually_verified():
    headers = _login()
    retailer = _create_retailer(headers)
    submitted = _request_location_update(headers, retailer["id"], location_source="manual")
    submitted.raise_for_status()
    request_id = submitted.json()["request"]["id"]
    _approve(headers, request_id)

    updated = client.get(f"/api/retailers/{retailer['id']}", headers=headers)
    updated.raise_for_status()
    assert updated.json()["location_verification_status"] == "manually_verified"


def test_second_pending_request_for_same_retailer_is_flagged_as_duplicate():
    headers = _login()
    retailer = _create_retailer(headers)

    first = _request_location_update(headers, retailer["id"])
    first.raise_for_status()

    second = _request_location_update(headers, retailer["id"], latitude=13.0, longitude=78.0)
    second.raise_for_status()
    matches = second.json()["request"]["duplicate_matches"]
    assert any(match["source"] == "pending_request" for match in matches)


def test_location_update_request_cannot_be_merged():
    headers = _login()
    retailer = _create_retailer(headers)
    submitted = _request_location_update(headers, retailer["id"])
    submitted.raise_for_status()
    request_id = submitted.json()["request"]["id"]

    review = client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=headers, json={})
    review.raise_for_status()

    merge = client.post(
        f"/api/admin/master-requests/{request_id}/merge",
        headers=headers,
        json={"existing_master_id": retailer["id"]},
    )
    assert merge.status_code == 422


def test_regression_retailer_master_request_creation_still_works():
    headers = _login()
    unique = uuid4().hex[:8].upper()
    created = client.post(
        "/api/master-requests",
        headers=headers,
        json={"master_type": "retailer", "values": {"name": f"New Retail Outlet {unique}"}},
    )
    created.raise_for_status()
    request_id = created.json()["id"]

    submitted = client.post(f"/api/master-requests/{request_id}/submit", headers=headers)
    submitted.raise_for_status()

    review = client.post(f"/api/admin/master-requests/{request_id}/start-review", headers=headers, json={})
    review.raise_for_status()

    approved = client.post(f"/api/admin/master-requests/{request_id}/approve", headers=headers)
    approved.raise_for_status()
    body = approved.json()
    assert body["request"]["status"] == "approved"
    assert body["request"]["created_master_type"] == "retailer"
