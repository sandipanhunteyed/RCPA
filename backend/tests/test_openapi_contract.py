import os

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test-contract.db")

from fastapi.testclient import TestClient

from app.main import app


def test_required_api_contract_paths_exist():
    client = TestClient(app)
    schema = client.get("/api/openapi.json").json()
    paths = schema["paths"]
    required = [
        "/api/auth/login",
        "/api/auth/refresh",
        "/api/auth/me",
        "/api/products",
        "/api/retailers",
        "/api/competitors",
        "/api/doctors",
        "/api/hospitals",
        "/api/territories",
        "/api/specialities",
        "/api/degrees",
        "/api/users",
        "/api/roles",
        "/api/survey-templates",
        "/api/survey-templates/{template_id}/fields",
        "/api/survey-template-fields/{field_id}",
        "/api/survey-template-fields/reorder",
        "/api/survey-entries",
        "/api/survey-entries/{entry_id}/submit",
        "/api/survey-entries/{entry_id}/approve",
        "/api/survey-entries/{entry_id}/reject",
        "/api/exports/survey-entries.csv",
        "/api/exports/survey-entries.xlsx",
        "/api/dashboard/summary",
        "/api/notifications",
        "/api/notifications/unread-count",
        "/api/notification-preferences",
        "/api/mobile/device-tokens",
    ]
    for path in required:
        assert path in paths
