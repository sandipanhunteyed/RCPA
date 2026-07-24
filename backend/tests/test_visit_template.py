from __future__ import annotations

import asyncio
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.audit import AuditLog
from app.models.master import Product
from app.models.user import Company, Role, RoleCode, User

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


async def _seed_product(company_id) -> Product:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        product = Product(company_id=company_id, name=f"Product {suffix}", sku=f"SKU-{suffix}")
        db.add(product)
        await db.commit()
        await db.refresh(product)
        return product
    raise AssertionError("no session")


async def _seed_foreign_template_owner() -> Company:
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        company = Company(name=f"Other Co {suffix}", code=f"VTC{suffix}")
        db.add(company)
        await db.commit()
        await db.refresh(company)
        return company
    raise AssertionError("no session")


async def _create_isolated_admin() -> dict:
    """A brand-new company + admin, so default-template invariants can be tested
    without interference from templates other tests left behind on the shared demo company."""
    async for db in get_db():
        suffix = uuid4().hex[:8].upper()
        company = Company(name=f"Visit Template Co {suffix}", code=f"VTA{suffix}")
        db.add(company)
        await db.flush()
        role = Role(company_id=company.id, code=RoleCode.ADMIN.value, name="Admin")
        db.add(role)
        await db.flush()
        email = f"vt-admin-{uuid4().hex[:8].lower()}@example.com"
        db.add(User(company_id=company.id, role_id=role.id, name=f"VT Admin {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123")))
        await db.commit()
        return {"email": email, "password": "secret123", "company_id": str(company.id)}
    raise AssertionError("no session")


async def _create_field_staff_user(company_id) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.FIELD_STAFF.value))
        assert role is not None
        suffix = uuid4().hex[:8].upper()
        email = f"mr-{suffix.lower()}@example.com"
        db.add(User(company_id=company_id, role_id=role.id, name=f"MR {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123")))
        await db.commit()
        return {"email": email, "password": "secret123"}
    raise AssertionError("no session")


def _create_template(headers, **overrides) -> dict:
    payload = {"name": f"Template {uuid4().hex[:6].upper()}"}
    payload.update(overrides)
    response = client.post("/api/visit-templates", headers=headers, json=payload)
    response.raise_for_status()
    return response.json()


def test_first_template_becomes_default_and_seeds_required_sections():
    isolated = _db_run(_create_isolated_admin())
    headers = _login(isolated["email"], isolated["password"])
    template = _create_template(headers)
    assert template["is_default"] is True
    assert template["is_active"] is True
    section_keys = {section["section_key"] for section in template["sections"]}
    assert section_keys == {
        "visit_context",
        "product_observation",
        "competitor_observation",
        "doctor_references",
        "prescription_observation",
        "visit_outcome",
        "attachments",
    }


def test_second_template_does_not_become_default_unless_activated():
    isolated = _db_run(_create_isolated_admin())
    headers = _login(isolated["email"], isolated["password"])
    first = _create_template(headers)
    second = _create_template(headers)
    assert first["is_default"] is True
    assert second["is_default"] is False


def test_exactly_one_default_template_after_activation():
    isolated = _db_run(_create_isolated_admin())
    headers = _login(isolated["email"], isolated["password"])
    first = _create_template(headers)
    second = _create_template(headers)
    assert first["is_default"] is True
    assert second["is_default"] is False

    activated = client.post(f"/api/visit-templates/{second['id']}/activate", headers=headers)
    activated.raise_for_status()
    assert activated.json()["is_default"] is True

    refreshed_first = client.get(f"/api/visit-templates/{first['id']}", headers=headers).json()
    assert refreshed_first["is_default"] is False


def test_clone_template_copies_sections_fields_and_active_products():
    headers = _login()
    admin = _db_run(_admin_user())
    product = _db_run(_seed_product(admin.company_id))
    source = _create_template(headers)
    context_section = next(s for s in source["sections"] if s["section_key"] == "visit_context")

    field = client.post(
        f"/api/visit-templates/{source['id']}/fields",
        headers=headers,
        json={"section_id": context_section["id"], "field_key": "custom_note", "label": "Custom Note", "field_type": "text"},
    )
    field.raise_for_status()
    client.put(f"/api/visit-templates/{source['id']}/active-products", headers=headers, json={"product_ids": [str(product.id)]}).raise_for_status()

    cloned = client.post(f"/api/visit-templates/{source['id']}/clone", headers=headers, json={"name": "Cloned Template"})
    cloned.raise_for_status()
    body = cloned.json()
    assert body["name"] == "Cloned Template"
    assert body["is_default"] is False
    assert body["version"] == 1
    cloned_context = next(s for s in body["sections"] if s["section_key"] == "visit_context")
    assert any(f["field_key"] == "custom_note" for f in cloned_context["fields"])
    assert [p["product_id"] for p in body["active_products"]] == [str(product.id)]


def test_field_ordering_via_reorder_endpoint():
    headers = _login()
    template = _create_template(headers)
    section = next(s for s in template["sections"] if s["section_key"] == "product_observation")

    first = client.post(f"/api/visit-templates/{template['id']}/fields", headers=headers, json={"section_id": section["id"], "field_key": "note_a", "label": "Note A"}).json()
    second = client.post(f"/api/visit-templates/{template['id']}/fields", headers=headers, json={"section_id": section["id"], "field_key": "note_b", "label": "Note B"}).json()

    reordered = client.post(
        f"/api/visit-templates/{template['id']}/fields/reorder",
        headers=headers,
        json={"fields": [{"field_id": second["id"], "sort_order": 1}, {"field_id": first["id"], "sort_order": 2}]},
    )
    reordered.raise_for_status()
    ordered_ids = [item["id"] for item in reordered.json()]
    assert ordered_ids.index(second["id"]) < ordered_ids.index(first["id"])


def test_section_ordering_via_reorder_endpoint():
    headers = _login()
    template = _create_template(headers)
    outcome = next(s for s in template["sections"] if s["section_key"] == "visit_outcome")
    context = next(s for s in template["sections"] if s["section_key"] == "visit_context")

    reordered = client.post(
        f"/api/visit-templates/{template['id']}/sections/reorder",
        headers=headers,
        json={"sections": [{"section_id": outcome["id"], "sort_order": 1}, {"section_id": context["id"], "sort_order": 2}]},
    )
    reordered.raise_for_status()
    ordered_keys = [item["section_key"] for item in reordered.json()]
    assert ordered_keys.index("visit_outcome") < ordered_keys.index("visit_context")


def test_core_relational_field_key_is_rejected():
    headers = _login()
    template = _create_template(headers)
    section = next(s for s in template["sections"] if s["section_key"] == "visit_context")

    response = client.post(
        f"/api/visit-templates/{template['id']}/fields", headers=headers, json={"section_id": section["id"], "field_key": "retailer_id", "label": "Retailer"}
    )
    assert response.status_code == 422


def test_radius_behavior_must_be_warn_or_block():
    headers = _login()
    response = client.post("/api/visit-templates", headers=headers, json={"name": "Bad Radius", "radius_behavior": "explode"})
    assert response.status_code == 422


async def _create_foreign_admin(company_id) -> dict:
    async for db in get_db():
        role = await db.scalar(select(Role).where(Role.company_id == company_id, Role.code == RoleCode.ADMIN.value))
        if not role:
            role = Role(company_id=company_id, code=RoleCode.ADMIN.value, name="Admin")
            db.add(role)
            await db.flush()
        suffix = uuid4().hex[:8].upper()
        email = f"admin-{suffix.lower()}@example.com"
        db.add(User(company_id=company_id, role_id=role.id, name=f"Admin {suffix}", email=email, phone="9876543210", hashed_password=hash_password("secret123")))
        await db.commit()
        return {"email": email, "password": "secret123"}
    raise AssertionError("no session")


def test_company_isolation_for_visit_templates():
    headers = _login()
    template = _create_template(headers)
    foreign_company = _db_run(_seed_foreign_template_owner())

    detail_as_owner = client.get(f"/api/visit-templates/{template['id']}", headers=headers)
    detail_as_owner.raise_for_status()

    foreign_admin = _db_run(_create_foreign_admin(foreign_company.id))
    foreign_headers = _login(foreign_admin["email"], foreign_admin["password"])

    cross_company = client.get(f"/api/visit-templates/{template['id']}", headers=foreign_headers)
    assert cross_company.status_code == 404


def test_field_staff_cannot_manage_visit_templates():
    admin = _db_run(_admin_user())
    mr = _db_run(_create_field_staff_user(admin.company_id))
    mr_headers = _login(mr["email"], mr["password"])
    response = client.post("/api/visit-templates", headers=mr_headers, json={"name": "Should Fail"})
    assert response.status_code == 403


def test_cannot_delete_or_deactivate_default_template():
    isolated = _db_run(_create_isolated_admin())
    headers = _login(isolated["email"], isolated["password"])
    template = _create_template(headers)
    assert template["is_default"] is True

    delete_attempt = client.delete(f"/api/visit-templates/{template['id']}", headers=headers)
    assert delete_attempt.status_code == 422

    deactivate_attempt = client.patch(f"/api/visit-templates/{template['id']}", headers=headers, json={"is_active": False})
    assert deactivate_attempt.status_code == 422


def test_active_products_replace_semantics():
    headers = _login()
    admin = _db_run(_admin_user())
    product_a = _db_run(_seed_product(admin.company_id))
    product_b = _db_run(_seed_product(admin.company_id))
    template = _create_template(headers)

    first = client.put(f"/api/visit-templates/{template['id']}/active-products", headers=headers, json={"product_ids": [str(product_a.id), str(product_b.id)]})
    first.raise_for_status()
    assert {p["product_id"] for p in first.json()["active_products"]} == {str(product_a.id), str(product_b.id)}

    replaced = client.put(f"/api/visit-templates/{template['id']}/active-products", headers=headers, json={"product_ids": [str(product_a.id)]})
    replaced.raise_for_status()
    assert {p["product_id"] for p in replaced.json()["active_products"]} == {str(product_a.id)}


def test_unknown_product_rejected_from_active_products():
    headers = _login()
    template = _create_template(headers)
    response = client.put(f"/api/visit-templates/{template['id']}/active-products", headers=headers, json={"product_ids": [str(uuid4())]})
    assert response.status_code == 404


async def _audit_actions_for(entity_type: str, entity_id: str) -> set[str]:
    async for db in get_db():
        rows = list((await db.scalars(select(AuditLog).where(AuditLog.entity_type == entity_type, AuditLog.entity_id == UUID(entity_id)))).all())
        return {row.action for row in rows}
    raise AssertionError("no session")


def test_audit_events_recorded_for_template_lifecycle():
    headers = _login()
    template = _create_template(headers)
    client.patch(f"/api/visit-templates/{template['id']}", headers=headers, json={"description": "Updated description"}).raise_for_status()
    cloned = client.post(f"/api/visit-templates/{template['id']}/clone", headers=headers, json={}).json()
    client.post(f"/api/visit-templates/{cloned['id']}/activate", headers=headers).raise_for_status()

    template_actions = _db_run(_audit_actions_for("visit_template", template["id"]))
    assert "visit_template.created" in template_actions
    assert "visit_template.updated" in template_actions

    clone_actions = _db_run(_audit_actions_for("visit_template", cloned["id"]))
    assert "visit_template.cloned" in clone_actions
    assert "visit_template.activated" in clone_actions


def test_legacy_survey_and_retailer_visit_apis_still_work():
    headers = _login()
    templates = client.get("/api/survey-templates?size=5", headers=headers)
    templates.raise_for_status()
    visits = client.get("/api/retailer-visits?size=5", headers=headers)
    visits.raise_for_status()
