from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password, utcnow
from app.models.base import Base
from app.models.notification import Notification
from app.models.master import Territory
from app.models.reminder import Reminder, ReminderAssignment, ReminderDeliveryLog, ReminderRecipient, ReminderStatus
from app.models.user import Company, Permission, Role, RoleCode, User, role_permissions
from app.schemas.reminder import ReminderAssignmentIn, ReminderCreate, ReminderUpdate
from app.services import reminder_service
from app.services.reminder_service import create_reminder, delete_reminder, list_reminders_for_user, update_reminder


@dataclass
class ReminderSeed:
    company: Company
    admin: User
    manager: User
    field_user: User
    territory: Territory
    admin_role: Role
    manager_role: Role
    field_role: Role




@pytest.fixture(autouse=True)
def stub_audit(monkeypatch):
    async def _noop(*args, **kwargs):
        return None

    monkeypatch.setattr(reminder_service, "audit", _noop)

@pytest.fixture
async def db_session():
    engine = create_async_engine(
        'sqlite+aiosqlite:///:memory:',
        future=True,
        connect_args={'check_same_thread': False},
        poolclass=StaticPool,
    )
    tables = [
        Company.__table__,
        Territory.__table__,
        Permission.__table__,
        Role.__table__,
        role_permissions,
        User.__table__,
        Notification.__table__,
        Reminder.__table__,
        ReminderAssignment.__table__,
        ReminderRecipient.__table__,
        ReminderDeliveryLog.__table__,
    ]
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: Base.metadata.create_all(sync_conn, tables=tables))
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session
    await engine.dispose()


async def seed_data(db_session) -> ReminderSeed:
    company = Company(name='Acme Medical', code='ACME')
    db_session.add(company)
    await db_session.flush()

    permission_codes = sorted({
        'reminders.view', 'reminders.create', 'reminders.edit', 'reminders.delete', 'reminders.assign', 'reminders.manage'
    })
    permissions = []
    for code in permission_codes:
        permission = Permission(code=code, description=code)
        permissions.append(permission)
    db_session.add_all(permissions)
    await db_session.flush()

    territory = Territory(company_id=company.id, name='Patna Territory', area='Kankarbagh')
    admin_role = Role(company_id=company.id, name='Admin', code=RoleCode.ADMIN.value)
    manager_role = Role(company_id=company.id, name='Manager', code=RoleCode.MANAGER.value)
    field_role = Role(company_id=company.id, name='Field Staff', code=RoleCode.FIELD_STAFF.value)
    admin_role.permissions.extend(permissions)
    manager_role.permissions.extend([p for p in permissions if p.code in {'reminders.view', 'reminders.create', 'reminders.edit', 'reminders.assign'}])
    field_role.permissions.extend([p for p in permissions if p.code == 'reminders.view'])
    db_session.add_all([territory, admin_role, manager_role, field_role])
    await db_session.flush()

    admin = User(company_id=company.id, role_id=admin_role.id, territory_id=territory.id, name='Admin One', email='admin@example.com', phone='9999999991', hashed_password=hash_password('secret123'), role=admin_role)
    manager = User(company_id=company.id, role_id=manager_role.id, territory_id=territory.id, name='Manager One', email='manager@example.com', phone='9999999992', hashed_password=hash_password('secret123'), role=manager_role)
    field_user = User(company_id=company.id, role_id=field_role.id, territory_id=territory.id, name='Field One', email='field@example.com', phone='9999999993', hashed_password=hash_password('secret123'), role=field_role)
    db_session.add_all([admin, manager, field_user])
    await db_session.commit()
    return ReminderSeed(company=company, admin=admin, manager=manager, field_user=field_user, territory=territory, admin_role=admin_role, manager_role=manager_role, field_role=field_role)


@pytest.mark.asyncio
async def test_create_and_list_reminder_visibility(db_session):
    seed = await seed_data(db_session)
    reminder = await create_reminder(
        db_session,
        seed.admin,
        ReminderCreate(
            title='Submit monthly expense',
            description='Upload the final signed copy.',
            due_at=utcnow() + timedelta(days=1),
            status='scheduled',
            assignments=[ReminderAssignmentIn(assignment_type='user', user_id=seed.field_user.id)],
        ),
    )
    assert reminder.title == 'Submit monthly expense'

    admin_items, _ = await list_reminders_for_user(db_session, user=seed.admin, search=None, page=1, size=20)
    field_items, _ = await list_reminders_for_user(db_session, user=seed.field_user, search=None, page=1, size=20)
    assert len(admin_items) == 1
    assert len(field_items) == 1
    assert field_items[0].audience_summary.label == 'Field One'


@pytest.mark.asyncio
async def test_update_and_soft_delete_reminder(db_session):
    seed = await seed_data(db_session)
    reminder = await create_reminder(
        db_session,
        seed.admin,
        ReminderCreate(
            title='Doctor follow-up',
            due_at=utcnow() + timedelta(days=2),
            assignments=[ReminderAssignmentIn(assignment_type='territory', territory_id=seed.territory.id)],
        ),
    )
    updated = await update_reminder(db_session, seed.admin, reminder.id, ReminderUpdate(title='Doctor follow-up updated'))
    assert updated.title == 'Doctor follow-up updated'

    await delete_reminder(db_session, seed.admin, reminder.id)
    rows, total = await list_reminders_for_user(db_session, user=seed.admin, search=None, page=1, size=20)
    assert total == 0
    assert rows == []


@pytest.mark.asyncio
async def test_creator_scope_blocks_field_user_edit(db_session):
    seed = await seed_data(db_session)
    reminder = await create_reminder(
        db_session,
        seed.manager,
        ReminderCreate(
            title='Coverage plan',
            due_at=utcnow() + timedelta(days=3),
            assignments=[ReminderAssignmentIn(assignment_type='all_company_users')],
        ),
    )
    with pytest.raises(Exception):
        await update_reminder(db_session, seed.field_user, reminder.id, ReminderUpdate(title='Should fail'))

