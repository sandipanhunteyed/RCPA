from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.main import app
from app.models.master import Product, Retailer, Territory
from app.models.user import User

client = TestClient(app)

GPS_PAYLOAD = {"latitude": 12.9, "longitude": 77.5, "accuracy_meters": 10, "location_source": "gps", "permission_state": "granted"}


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


async def _seed_retailer(company_id) -> Retailer:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        retailer = Retailer(company_id=company_id, name=f"Retailer {suffix}", normalized_name=f"retailer {suffix}".lower())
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


def test_orders_report_and_top_retailers_report_reflect_a_real_order():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))

    visit = client.post("/api/retailer-visits", headers=headers, json={"retailer_id": str(retailer.id), "territory_id": str(territory.id), "visit_date": "2026-07-28"}).json()
    client.post(f"/api/retailer-visits/{visit['id']}/products", headers=headers, json={"product_id": str(product.id), "retailer_order_qty": 4, "ptr": 50}).raise_for_status()
    client.post(f"/api/retailer-visits/{visit['id']}/submit", headers=headers).raise_for_status()

    orders_report = client.get("/api/reports/orders_report", headers=headers, params={"territory_id": str(territory.id)})
    orders_report.raise_for_status()
    order_rows = orders_report.json()["rows"]
    assert any(row["status"] == "pending" and float(row["total_amount"]) == 200.0 for row in order_rows)

    top_retailers = client.get("/api/reports/top_retailers_by_sales", headers=headers, params={"territory_id": str(territory.id)})
    top_retailers.raise_for_status()
    retailer_rows = top_retailers.json()["rows"]
    matching = [row for row in retailer_rows if row["retailer"] == retailer.name]
    assert matching, "expected the seeded retailer to appear in the top retailers by sales report"
    assert float(matching[0]["total_sales_amount"]) == 200.0


def test_attendance_report_reflects_a_punch_in():
    headers = _login()
    admin = _db_run(_admin_user())

    punch_in = client.post("/api/attendance/punch-in", headers=headers, json=GPS_PAYLOAD)
    assert punch_in.status_code in (200, 422)  # 422 only if the admin already punched in today from an earlier test

    report = client.get("/api/reports/attendance_report", headers=headers, params={"user_id": str(admin.id)})
    report.raise_for_status()
    rows = report.json()["rows"]
    assert any(row["punch_in_at"] is not None for row in rows)
