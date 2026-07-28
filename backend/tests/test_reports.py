from __future__ import annotations

from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password, utcnow
from app.models.base import Base
from app.models.master import Product, Territory
from app.models.user import Company, Permission, Role, RoleCode, User, role_permissions
from app.services import report_service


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
