from __future__ import annotations

from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _login(email: str = "admin@rcpa.local", password: str = "admin123") -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    res.raise_for_status()
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_campaign_crud_delivery_and_tracking():
    headers = _login()
    now = datetime.now(timezone.utc)
    payload = {
        "owner_type": "TENANT",
        "title": "Pytest Web Popup",
        "body": "Big company campaign announcement",
        "placement": "WEB_POPUP",
        "action_type": "EXTERNAL_URL",
        "action_destination": "https://example.com",
        "audience_type": "ALL_MY_TENANT_USERS",
        "audience_details": {"popup_size": "lg"},
        "start_at": (now - timedelta(minutes=10)).isoformat(),
        "end_at": (now + timedelta(days=2)).isoformat(),
        "priority": 10,
        "frequency_cap": "ONCE_PER_DAY",
    }
    created = client.post("/api/campaigns", headers=headers, json=payload)
    created.raise_for_status()
    cid = created.json()["id"]
    assert created.json()["status"] == "draft"

    # Draft campaign should not appear in delivery
    deliv_draft = client.get("/api/campaigns/delivery/web", headers=headers)
    deliv_draft.raise_for_status()
    assert all(item["id"] != cid for item in deliv_draft.json())

    # Publish -> appears in /delivery/web
    pub = client.post(f"/api/campaigns/{cid}/publish", headers=headers)
    pub.raise_for_status()
    assert pub.json()["status"] == "active"

    deliv_active = client.get("/api/campaigns/delivery/web", headers=headers)
    deliv_active.raise_for_status()
    assert any(item["id"] == cid for item in deliv_active.json())

    # Track impression, click, dismiss
    client.post(f"/api/campaigns/{cid}/impression", headers=headers).raise_for_status()
    client.post(f"/api/campaigns/{cid}/click", headers=headers).raise_for_status()
    client.post(f"/api/campaigns/{cid}/dismiss", headers=headers).raise_for_status()

    fetched = client.get(f"/api/campaigns/{cid}", headers=headers)
    fetched.raise_for_status()
    assert fetched.json()["impressions_count"] == 1
    assert fetched.json()["clicks_count"] == 1
    assert fetched.json()["dismissals_count"] == 1

    # Pause, archive, delete
    assert client.post(f"/api/campaigns/{cid}/pause", headers=headers).json()["status"] == "paused"
    assert client.post(f"/api/campaigns/{cid}/archive", headers=headers).json()["status"] == "archived"
    assert client.delete(f"/api/campaigns/{cid}", headers=headers).json()["ok"] is True


def test_external_url_rejects_javascript_scheme():
    headers = _login()
    now = datetime.now(timezone.utc)
    bad = client.post(
        "/api/campaigns",
        headers=headers,
        json={
            "owner_type": "TENANT",
            "title": "Bad URL",
            "placement": "WEB_POPUP",
            "action_type": "EXTERNAL_URL",
            "action_destination": "javascript:alert(1)",
            "audience_type": "ALL_MY_TENANT_USERS",
            "start_at": (now - timedelta(minutes=5)).isoformat(),
            "end_at": (now + timedelta(days=1)).isoformat(),
        },
    )
    assert bad.status_code == 422
