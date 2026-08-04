from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password, utcnow
from app.main import app
from app.models.base import Base
from app.models.master import Product, Territory
from app.models.order import Order, OrderItem
from app.models.user import Company, Permission, Role, RoleCode, User, role_permissions
from app.services import report_service

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
async def db_session():
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        future=True,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    tables = [
        Company.__table__,
        Permission.__table__,
        Role.__table__,
        role_permissions,
        Territory.__table__,
        User.__table__,
        Product.__table__,
    ]
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: Base.metadata.create_all(sync_conn, tables=tables))
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session
    await engine.dispose()


async def seed_reports_data(db_session):
    company = Company(name="Demo Reports Company", code="RPT")
    db_session.add(company)
    await db_session.flush()

    permission_view = Permission(code="reports.view", description="reports view")
    permission_export = Permission(code="reports.export", description="reports export")
    db_session.add_all([permission_view, permission_export])
    await db_session.flush()

    role = Role(company_id=company.id, name="Admin", code=RoleCode.ADMIN.value, permissions=[permission_view, permission_export])
    territory = Territory(company_id=company.id, name="Patna Central", area="Kankarbagh")
    db_session.add_all([role, territory])
    await db_session.flush()

    user = User(company_id=company.id, role=role, territory_id=territory.id, name="Reports Admin", email="reports@example.com", phone="9999999999", hashed_password=hash_password("secret123"))
    product = Product(company_id=company.id, name="Absoliv", sku="ABSOLIV")
    db_session.add_all([user, product])
    await db_session.commit()
    return user


@pytest.mark.asyncio
async def test_report_catalog_contains_core_reports(db_session):
    catalog = report_service.list_catalog()
    keys = {item.key for item in catalog}
    assert "survey_entry_summary" in keys
    assert "doctor_master_report" in keys
    assert "permission_assignment_report" in keys
    assert "top_retailers_by_sales" in keys
    assert "top_doctors_by_prescriptions" in keys
    assert "top_employees_by_sales" in keys
    assert "attendance_report" in keys
    assert "orders_report" in keys

    by_key = {item.key: item for item in catalog}
    assert by_key["top_retailers_by_sales"].category == "Retailer Visit Reports"
    assert by_key["attendance_report"].category == "Attendance Reports"
    assert by_key["orders_report"].category == "Order Reports"


@pytest.mark.asyncio
async def test_survey_entry_summary_report_uses_human_labels(db_session, monkeypatch):
    user = await seed_reports_data(db_session)

    async def _noop(*args, **kwargs):
        return None

    async def _fake_entries(*args, **kwargs):
        return [{
            "display_reference": "RCPA-20260714-0001",
            "product_name": "Absoliv",
            "status": "submitted",
            "retailer_name": "Sample Retailer",
            "doctor_name": "Dr Sample",
            "submitted_by_name": "Reports Admin",
            "submitted_by_email": "reports@example.com",
            "area_name": "Kankarbagh",
            "city": "Patna",
            "created_at": utcnow() - timedelta(hours=1),
            "submitted_at": utcnow() - timedelta(hours=1),
            "captured_fields_count": 14,
            "total_fields_count": 16,
        }]

    monkeypatch.setattr(report_service, "audit", _noop)
    monkeypatch.setattr(report_service, "_serialized_entries", _fake_entries)
    result = await report_service.run_report(db_session, user, "survey_entry_summary", {}, 1, 20)

    assert result.title == "Survey Entry Summary"
    assert result.rows[0]["product"] == "Absoliv"
    assert result.rows[0]["submitted"] == 1
    assert all("uuid" not in str(value).lower() for row in result.rows for value in row.values() if value is not None)


def _order_totals_from_db() -> list[Order]:
    async def _fetch():
        async for db in get_db():
            return list((await db.scalars(select(Order))).all())
        raise AssertionError("no session")

    import asyncio

    return asyncio.run(_fetch())


def _order_items_from_db(order_id) -> list[OrderItem]:
    async def _fetch():
        async for db in get_db():
            return list((await db.scalars(select(OrderItem).where(OrderItem.order_id == order_id))).all())
        raise AssertionError("no session")

    import asyncio

    return asyncio.run(_fetch())


def test_order_tax_value_report_matches_stored_order_totals():
    """Part 18: report totals must equal source records, not be recomputed from display strings."""
    headers = _login("admin@rcpa.local", "admin123")
    orders = _order_totals_from_db()
    if not orders:
        pytest.skip("No orders exist in this environment to verify against")

    response = client.get("/api/reports/order_tax_value_report", headers=headers, params={"size": 200})
    response.raise_for_status()
    rows_by_id = {row["order_id"]: row for row in response.json()["rows"]}

    checked = 0
    for order in orders:
        row = rows_by_id.get(str(order.id))
        if row is None:
            continue  # outside this admin's report scope/page -- not a failure
        checked += 1
        expected_grand_total = order.grand_total if order.grand_total is not None else order.total_amount
        if expected_grand_total is not None:
            assert row["grand_total"] == pytest.approx(float(expected_grand_total)), f"Order {order.order_reference} grand_total mismatch"
        if order.subtotal_amount is not None:
            assert row["subtotal"] == pytest.approx(float(order.subtotal_amount)), f"Order {order.order_reference} subtotal mismatch"
    assert checked > 0, "None of the seeded orders were found in the report output"


def test_product_wise_orders_report_quantity_equals_sum_of_order_items():
    headers = _login("admin@rcpa.local", "admin123")
    response = client.get("/api/reports/product_wise_orders_report", headers=headers, params={"size": 200})
    response.raise_for_status()
    rows = response.json()["rows"]
    if not rows:
        pytest.skip("No order items exist in this environment to verify against")

    orders = [order for order in _order_totals_from_db() if order.status != "cancelled"]
    all_items: list[OrderItem] = []
    for order in orders:
        all_items.extend(_order_items_from_db(order.id))

    by_product: dict[str, Decimal] = {}
    for item in all_items:
        by_product[item.product_name or "Unknown"] = by_product.get(item.product_name or "Unknown", Decimal("0")) + (item.quantity or Decimal("0"))

    for row in rows:
        expected = by_product.get(row["product"])
        if expected is None:
            continue
        assert row["total_quantity"] == pytest.approx(float(expected)), f"Product {row['product']} quantity mismatch vs source OrderItems"
