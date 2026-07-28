from __future__ import annotations

import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.main import app
from app.models.master import Product, Retailer, Territory
from app.models.order import Order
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


def _create_visit(headers, retailer_id, territory_id) -> dict:
    payload = {"retailer_id": retailer_id, "territory_id": territory_id, "visit_date": "2026-07-28"}
    return client.post("/api/retailer-visits", headers=headers, json=payload).json()


def test_submitting_a_visit_with_no_order_quantity_creates_no_order():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id))

    client.post(f"/api/retailer-visits/{visit['id']}/products", headers=headers, json={"product_id": str(product.id), "current_stock_qty": 5}).raise_for_status()
    client.post(f"/api/retailer-visits/{visit['id']}/submit", headers=headers).raise_for_status()

    async def _fetch():
        async for db in get_db():
            return await db.scalar(select(Order).where(Order.retailer_visit_id == visit["id"]))
        raise AssertionError("no session")

    assert _db_run(_fetch()) is None


def test_submitting_a_visit_with_order_quantity_creates_an_order_with_derived_fields():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id))

    client.post(
        f"/api/retailer-visits/{visit['id']}/products", headers=headers,
        json={"product_id": str(product.id), "retailer_order_qty": 10, "ptr": 25},
    ).raise_for_status()
    submitted = client.post(f"/api/retailer-visits/{visit['id']}/submit", headers=headers)
    submitted.raise_for_status()

    orders = client.get("/api/orders", headers=headers, params={"retailer_id": str(retailer.id)}).json()
    assert orders["total"] == 1
    order = orders["items"][0]
    assert order["retailer_id"] == str(retailer.id)
    assert order["territory_id"] == str(territory.id)
    assert order["status"] == "pending"
    assert float(order["total_amount"]) == 250.0

    detail = client.get(f"/api/orders/{order['id']}", headers=headers)
    detail.raise_for_status()
    items = detail.json()["items"]
    assert len(items) == 1
    assert float(items[0]["quantity"]) == 10.0
    assert float(items[0]["unit_price"]) == 25.0


def test_order_status_transitions_enforce_valid_paths():
    headers = _login()
    admin = _db_run(_admin_user())
    territory = _db_run(_seed_territory(admin.company_id))
    retailer = _db_run(_seed_retailer(admin.company_id))
    product = _db_run(_seed_product(admin.company_id))
    visit = _create_visit(headers, str(retailer.id), str(territory.id))
    client.post(f"/api/retailer-visits/{visit['id']}/products", headers=headers, json={"product_id": str(product.id), "retailer_order_qty": 3}).raise_for_status()
    client.post(f"/api/retailer-visits/{visit['id']}/submit", headers=headers).raise_for_status()

    orders = client.get("/api/orders", headers=headers, params={"retailer_id": str(retailer.id)}).json()
    order_id = orders["items"][0]["id"]

    invalid = client.post(f"/api/orders/{order_id}/status", headers=headers, json={"status": "dispatched"})
    assert invalid.status_code == 422

    confirmed = client.post(f"/api/orders/{order_id}/status", headers=headers, json={"status": "confirmed"})
    confirmed.raise_for_status()
    assert confirmed.json()["status"] == "confirmed"
    assert confirmed.json()["confirmed_at"] is not None

    dispatched = client.post(f"/api/orders/{order_id}/status", headers=headers, json={"status": "dispatched"})
    dispatched.raise_for_status()
    assert dispatched.json()["status"] == "dispatched"

    cannot_cancel_after_dispatch = client.post(f"/api/orders/{order_id}/status", headers=headers, json={"status": "cancelled"})
    assert cannot_cancel_after_dispatch.status_code == 422

    delivered = client.post(f"/api/orders/{order_id}/status", headers=headers, json={"status": "delivered"})
    delivered.raise_for_status()
    assert delivered.json()["status"] == "delivered"

    terminal = client.post(f"/api/orders/{order_id}/status", headers=headers, json={"status": "confirmed"})
    assert terminal.status_code == 422
