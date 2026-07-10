from __future__ import annotations

from dataclasses import dataclass

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.security import hash_password
from app.models.base import Base
from app.models.master import Product, Territory
from app.models.notification import DeviceToken, Notification, NotificationOutbox, NotificationPreference
from app.models.survey import EntryStatus, SurveyEntry, SurveyTemplate
from app.models.user import Company, Permission, Role, RoleCode, User, role_permissions
from app.repositories.notifications import notification_repo
from app.schemas.notification import NotificationCreate, NotificationPreferenceUpdate
from app.services import survey_entry_service
from app.services.notification_outbox import process_outbox_batch
from app.services.notification_service import notification_service


@dataclass
class SeedData:
    company: Company
    other_company: Company
    manager_role: Role
    admin_role: Role
    field_role: Role
    manager: User
    admin: User
    field_user: User
    other_user: User
    product: Product
    template: SurveyTemplate
    entry: SurveyEntry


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
        Territory.__table__,
        Permission.__table__,
        Role.__table__,
        role_permissions,
        User.__table__,
        Product.__table__,
        SurveyTemplate.__table__,
        SurveyEntry.__table__,
        Notification.__table__,
        NotificationPreference.__table__,
        NotificationOutbox.__table__,
        DeviceToken.__table__,
    ]
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: Base.metadata.create_all(sync_conn, tables=tables))
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session
    await engine.dispose()


async def seed_data(db_session) -> SeedData:
    company = Company(name="Acme Medical", code="ACME")
    other_company = Company(name="Other Medical", code="OTHER")
    permission = Permission(code="survey.view", description="Can view surveys")
    db_session.add_all([company, other_company, permission])
    await db_session.flush()

    territory = Territory(company_id=company.id, name="Patna Territory", area="Kankarbagh")
    other_territory = Territory(company_id=other_company.id, name="Delhi Territory", area="Dwarka")
    admin_role = Role(company_id=company.id, name="Admin", code=RoleCode.ADMIN.value)
    manager_role = Role(company_id=company.id, name="Manager", code=RoleCode.MANAGER.value)
    field_role = Role(company_id=company.id, name="Field Staff", code=RoleCode.FIELD_STAFF.value)
    other_admin_role = Role(company_id=other_company.id, name="Admin", code=RoleCode.ADMIN.value)
    admin_role.permissions.append(permission)
    manager_role.permissions.append(permission)
    field_role.permissions.append(permission)
    other_admin_role.permissions.append(permission)
    db_session.add_all([territory, other_territory, admin_role, manager_role, field_role, other_admin_role])
    await db_session.flush()

    manager = User(
        company_id=company.id,
        role_id=manager_role.id,
        territory_id=territory.id,
        name="Manager One",
        email="manager@example.com",
        phone="9999999991",
        hashed_password=hash_password("secret123"),
        role=manager_role,
    )
    admin = User(
        company_id=company.id,
        role_id=admin_role.id,
        territory_id=territory.id,
        name="Admin One",
        email="admin@example.com",
        phone="9999999992",
        hashed_password=hash_password("secret123"),
        role=admin_role,
    )
    field_user = User(
        company_id=company.id,
        role_id=field_role.id,
        territory_id=territory.id,
        manager_id=None,
        name="Field Staff One",
        email="field@example.com",
        phone="9999999993",
        hashed_password=hash_password("secret123"),
        role=field_role,
    )
    other_user = User(
        company_id=other_company.id,
        role_id=other_admin_role.id,
        territory_id=other_territory.id,
        name="Other Admin",
        email="other@example.com",
        phone="9999999994",
        hashed_password=hash_password("secret123"),
        role=other_admin_role,
    )
    db_session.add_all([manager, admin, field_user, other_user])
    await db_session.flush()

    field_user.manager_id = manager.id

    product = Product(company_id=company.id, name="Absoliv", sku="ABSOLIV")
    db_session.add(product)
    await db_session.flush()

    template = SurveyTemplate(company_id=company.id, product_id=product.id, name="Absoliv Template", target_count=40)
    db_session.add(template)
    await db_session.flush()

    entry = SurveyEntry(company_id=company.id, product_id=product.id, template_id=template.id, submitted_by=field_user.id, territory_id=territory.id, status=EntryStatus.DRAFT)
    db_session.add(entry)
    await db_session.commit()

    return SeedData(
        company=company,
        other_company=other_company,
        manager_role=manager_role,
        admin_role=admin_role,
        field_role=field_role,
        manager=manager,
        admin=admin,
        field_user=field_user,
        other_user=other_user,
        product=product,
        template=template,
        entry=entry,
    )


@pytest.mark.asyncio
async def test_create_notification_and_unread_count(db_session):
    seed = await seed_data(db_session)
    created = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.field_user.id,
        payload=NotificationCreate(
            recipient_user_id=seed.field_user.id,
            type="survey_approved",
            title="Survey approved",
            message="Your survey was approved.",
            severity="success",
            action_url="/survey",
        ),
    )
    assert created is not None
    count = await notification_service.get_unread_count(db_session, company_id=seed.company.id, user_id=seed.field_user.id)
    assert count == 1


@pytest.mark.asyncio
async def test_mark_read_and_mark_all_read(db_session):
    seed = await seed_data(db_session)
    first = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.field_user.id,
        payload=NotificationCreate(recipient_user_id=seed.field_user.id, type="survey_submitted", title="Submitted", message="One", action_url="/survey"),
    )
    second = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.field_user.id,
        payload=NotificationCreate(recipient_user_id=seed.field_user.id, type="survey_rejected", title="Rejected", message="Two", severity="warning", action_url="/survey"),
    )
    updated = await notification_service.mark_read(db_session, company_id=seed.company.id, user_id=seed.field_user.id, notification_id=first.id)
    assert updated is not None
    assert updated.is_read is True
    changed = await notification_service.mark_all_read(db_session, company_id=seed.company.id, user_id=seed.field_user.id)
    assert changed == 1
    refreshed = await db_session.get(Notification, second.id)
    assert refreshed.is_read is True


@pytest.mark.asyncio
async def test_company_isolation_and_user_cannot_read_another_user_notification(db_session):
    seed = await seed_data(db_session)
    notification = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.field_user.id,
        payload=NotificationCreate(recipient_user_id=seed.field_user.id, type="user_created", title="Welcome", message="Hi", action_url="/survey"),
    )
    assert notification is not None
    assert await notification_repo.get_notification(db_session, company_id=seed.company.id, user_id=seed.manager.id, notification_id=notification.id) is None
    assert await notification_repo.get_notification(db_session, company_id=seed.other_company.id, user_id=seed.other_user.id, notification_id=notification.id) is None
    denied = await notification_service.mark_read(db_session, company_id=seed.company.id, user_id=seed.manager.id, notification_id=notification.id)
    assert denied is None


@pytest.mark.asyncio
async def test_preference_filtering_skips_outbox_channels(db_session):
    seed = await seed_data(db_session)
    await notification_service.update_preferences(
        db_session,
        company_id=seed.company.id,
        user_id=seed.field_user.id,
        data=NotificationPreferenceUpdate(in_app_enabled=False, email_enabled=False, push_enabled=False, survey_submitted=False, survey_approved=True, survey_rejected=True, user_security=True, imports=True),
    )
    notification = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.field_user.id,
        payload=NotificationCreate(recipient_user_id=seed.field_user.id, type="survey_submitted", title="Submitted", message="Preferences disabled this event.", action_url="/survey"),
    )
    assert notification is not None
    outbox_rows = list((await db_session.scalars(select(NotificationOutbox).where(NotificationOutbox.notification_id == notification.id))).all())
    assert outbox_rows == []


@pytest.mark.asyncio
async def test_outbox_retry_behavior(db_session, monkeypatch):
    seed = await seed_data(db_session)
    monkeypatch.setattr(settings, "notification_email_enabled", True)
    await notification_service.update_preferences(
        db_session,
        company_id=seed.company.id,
        user_id=seed.field_user.id,
        data=NotificationPreferenceUpdate(in_app_enabled=False, email_enabled=True, push_enabled=False, survey_submitted=True, survey_approved=True, survey_rejected=True, user_security=True, imports=True),
    )
    notification = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.field_user.id,
        payload=NotificationCreate(recipient_user_id=seed.field_user.id, type="import_completed", title="Import done", message="Imported 8 rows.", severity="success", action_url="/survey"),
    )
    assert notification is not None
    result = await process_outbox_batch(db_session, batch_size=10)
    assert result["processed"] == 1
    outbox = await db_session.scalar(select(NotificationOutbox).where(NotificationOutbox.notification_id == notification.id))
    assert outbox is not None
    assert outbox.status == "pending"
    assert outbox.attempts == 1
    assert outbox.scheduled_at is not None
    assert outbox.last_error == "Email adapter not configured"
    monkeypatch.setattr(settings, "notification_email_enabled", False)


@pytest.mark.asyncio
async def test_survey_submitted_event(db_session, monkeypatch):
    seed = await seed_data(db_session)
    captured = {}

    async def fake_notify_managers_for_company(db, *, company_id, subject_user, payload_builder):
        payload = payload_builder(seed.manager)
        captured.update({"company_id": company_id, "subject_user": subject_user.id, "payload": payload})
        return []

    monkeypatch.setattr(survey_entry_service.notification_service, "notify_managers_for_company", fake_notify_managers_for_company)
    await survey_entry_service._notify_submission(db_session, actor=seed.field_user, entry=seed.entry)
    assert captured["company_id"] == seed.company.id
    assert captured["subject_user"] == seed.field_user.id
    assert captured["payload"].type == "survey_submitted"
    assert "Absoliv" in captured["payload"].message
    assert captured["payload"].action_url == "/admin/survey-entries"


@pytest.mark.asyncio
async def test_survey_approved_event(db_session, monkeypatch):
    seed = await seed_data(db_session)
    captured = {}

    async def fake_notify_user(db, *, company_id, recipient_user_id, payload):
        captured.update({"company_id": company_id, "recipient_user_id": recipient_user_id, "payload": payload})
        return None

    monkeypatch.setattr(survey_entry_service.notification_service, "notify_user", fake_notify_user)
    await survey_entry_service._notify_creator(
        db_session,
        actor=seed.manager,
        entry=seed.entry,
        title="Survey approved",
        message_builder=lambda product_name: f"Your RCPA survey for {product_name} was approved.",
        notification_type="survey_approved",
        severity="success",
    )
    assert captured["company_id"] == seed.company.id
    assert captured["recipient_user_id"] == seed.field_user.id
    assert captured["payload"].type == "survey_approved"
    assert captured["payload"].severity == "success"
    assert captured["payload"].action_url == "/survey"


@pytest.mark.asyncio
async def test_survey_rejected_event(db_session, monkeypatch):
    seed = await seed_data(db_session)
    captured = {}

    async def fake_notify_user(db, *, company_id, recipient_user_id, payload):
        captured.update({"company_id": company_id, "recipient_user_id": recipient_user_id, "payload": payload})
        return None

    monkeypatch.setattr(survey_entry_service.notification_service, "notify_user", fake_notify_user)
    reason = "Incorrect MRP"
    await survey_entry_service._notify_creator(
        db_session,
        actor=seed.manager,
        entry=seed.entry,
        title="Survey rejected",
        message_builder=lambda product_name: f"Your RCPA survey for {product_name} was rejected. Reason: {reason}.",
        notification_type="survey_rejected",
        severity="warning",
    )
    assert captured["payload"].type == "survey_rejected"
    assert captured["payload"].severity == "warning"
    assert "Incorrect MRP" in captured["payload"].message


@pytest.mark.asyncio
async def test_import_notification_creates_in_app_outbox(db_session):
    seed = await seed_data(db_session)
    notification = await notification_service.notify_user(
        db_session,
        company_id=seed.company.id,
        recipient_user_id=seed.admin.id,
        payload=NotificationCreate(
            recipient_user_id=seed.admin.id,
            type="import_completed",
            title="Survey import complete",
            message="Products processed: 1. Rows imported: 5. Rows skipped: 1.",
            severity="success",
            action_url="/survey",
        ),
    )
    assert notification is not None
    outbox = list((await db_session.scalars(select(NotificationOutbox).where(NotificationOutbox.notification_id == notification.id))).all())
    assert len(outbox) == 1
    assert outbox[0].channel == "in_app"
