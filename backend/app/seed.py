import asyncio

from sqlalchemy import select

from app.core.database import get_db
from app.core.security import hash_password
from app.models.master import Product
from app.models.survey import FieldType, OptionsSource, SurveyTemplate, SurveyTemplateField
from app.models.user import Company, Permission, Role, RoleCode, User

PRODUCTS = ["Absolvit LC", "Absoliv", "Doremax", "Quoraheal"]
WORKFORCE_PERMISSIONS = [
    "workforce.view",
    "workforce.create",
    "workforce.edit",
    "workforce.deactivate",
    "workforce.assign_manager",
    "workforce.assign_territory",
    "workforce.view_hierarchy",
    "workforce.export",
    "workforce.import",
]
MASTER_REQUEST_PERMISSIONS = [
    "master_requests.create",
    "master_requests.view_own",
    "master_requests.edit_own",
    "master_requests.submit",
    "master_requests.cancel",
    "master_requests.view_team",
    "master_requests.recommend",
    "master_requests.review",
    "master_requests.approve",
    "master_requests.reject",
    "master_requests.merge",
    "master_requests.assign_reviewer",
]
LOCATION_INTELLIGENCE_PERMISSIONS = [
    "nearby.view",
    "nearby.view_team",
    "location_intelligence.manage",
    "location_quality.view",
]

DEFAULT_PERMISSION_MAP = {
    RoleCode.SUPER_ADMIN.value: [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit", "survey.delete", "survey.manage", "survey.import", "survey.export",
        "products.view", "products.create", "products.edit", "products.delete", "products.manage", "products.import", "products.export",
        "retailers.view", "retailers.create", "retailers.edit", "retailers.delete", "retailers.manage", "retailers.import", "retailers.export",
        "doctors.view", "doctors.create", "doctors.edit", "doctors.delete", "doctors.manage", "doctors.import", "doctors.export",
        "hospitals.view", "hospitals.create", "hospitals.edit", "hospitals.delete", "hospitals.manage", "hospitals.import", "hospitals.export",
        "competitors.view", "competitors.create", "competitors.edit", "competitors.delete", "competitors.manage", "competitors.import", "competitors.export",
        "territories.view", "territories.create", "territories.edit", "territories.delete", "territories.manage", "territories.import", "territories.export",
        "specialities.view", "specialities.create", "specialities.edit", "specialities.delete", "specialities.manage", "specialities.import", "specialities.export",
        "degrees.view", "degrees.create", "degrees.edit", "degrees.delete", "degrees.manage", "degrees.import", "degrees.export",
        "templates.view", "templates.create", "templates.edit", "templates.delete", "templates.manage",
        "users.view", "users.create", "users.edit", "users.delete", "users.manage",
        "roles.view", "roles.create", "roles.edit", "roles.delete", "roles.manage",
        "imports.view", "imports.import", "imports.manage",
        "exports.view", "exports.export", "exports.manage",
        "reminders.view", "reminders.create", "reminders.edit", "reminders.delete", "reminders.assign", "reminders.acknowledge", "reminders.complete", "reminders.manage", "reminders.export",
        "reports.view", "reports.export", "reports.manage",
        "notifications.view", "notifications.manage",
        "audit_logs.view", "audit_logs.view_sensitive", "audit_logs.export", "audit_logs.manage_retention",
        "settings.view", "settings.edit", "settings.manage",
        "profile.view", "profile.edit",
        "attendance.view", "attendance.manage",
        "orders.view", "orders.manage",
        "leave_requests.review",
        "product_prices.view", "product_prices.manage",
        *WORKFORCE_PERMISSIONS,
        *MASTER_REQUEST_PERMISSIONS,
        *LOCATION_INTELLIGENCE_PERMISSIONS,
    ],
    RoleCode.ADMIN.value: [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit", "survey.delete", "survey.manage", "survey.import", "survey.export",
        "products.view", "products.create", "products.edit", "products.delete", "products.manage", "products.import", "products.export",
        "retailers.view", "retailers.create", "retailers.edit", "retailers.delete", "retailers.manage", "retailers.import", "retailers.export",
        "doctors.view", "doctors.create", "doctors.edit", "doctors.delete", "doctors.manage", "doctors.import", "doctors.export",
        "hospitals.view", "hospitals.create", "hospitals.edit", "hospitals.delete", "hospitals.manage", "hospitals.import", "hospitals.export",
        "competitors.view", "competitors.create", "competitors.edit", "competitors.delete", "competitors.manage", "competitors.import", "competitors.export",
        "territories.view", "territories.create", "territories.edit", "territories.delete", "territories.manage", "territories.import", "territories.export",
        "specialities.view", "specialities.create", "specialities.edit", "specialities.delete", "specialities.manage", "specialities.import", "specialities.export",
        "degrees.view", "degrees.create", "degrees.edit", "degrees.delete", "degrees.manage", "degrees.import", "degrees.export",
        "templates.view", "templates.create", "templates.edit", "templates.delete", "templates.manage",
        "users.view", "users.create", "users.edit", "users.delete", "users.manage",
        "roles.view", "roles.create", "roles.edit", "roles.manage",
        "notifications.view", "notifications.manage",
        "audit_logs.view",
        "reminders.view", "reminders.create", "reminders.edit", "reminders.delete", "reminders.assign", "reminders.acknowledge", "reminders.complete", "reminders.manage", "reminders.export",
        "reports.view", "reports.export", "reports.manage",
        "settings.view", "settings.manage",
        "attendance.view", "attendance.manage",
        "orders.view", "orders.manage",
        "leave_requests.review",
        "product_prices.view", "product_prices.manage",
        *WORKFORCE_PERMISSIONS,
        *MASTER_REQUEST_PERMISSIONS,
        *LOCATION_INTELLIGENCE_PERMISSIONS,
    ],
    RoleCode.MANAGER.value: [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit", "survey.export",
        "products.view",
        "retailers.view", "retailers.create", "retailers.edit",
        "doctors.view", "doctors.create", "doctors.edit",
        "hospitals.view", "hospitals.create", "hospitals.edit",
        "competitors.view", "competitors.create", "competitors.edit",
        "territories.view", "territories.create", "territories.edit",
        "specialities.view", "specialities.create", "specialities.edit",
        "degrees.view", "degrees.create", "degrees.edit",
        "notifications.view",
        "reports.view",
        "reminders.view", "reminders.create", "reminders.edit", "reminders.assign", "reminders.acknowledge", "reminders.complete",
        "workforce.view", "workforce.view_hierarchy",
        "master_requests.view_own", "master_requests.view_team", "master_requests.recommend",
        "attendance.view", "orders.view",
        "leave_requests.review",
        "product_prices.view",
        "nearby.view", "nearby.view_team",
    ],
    RoleCode.FIELD_STAFF.value: [
        "dashboard.view",
        "survey.view", "survey.create", "survey.edit",
        "products.view",
        "retailers.view", "retailers.create",
        "doctors.view", "doctors.create",
        "hospitals.view", "hospitals.create",
        "competitors.view",
        "territories.view",
        "specialities.view",
        "degrees.view",
        "notifications.view",
        "reminders.view", "reminders.acknowledge", "reminders.complete",
        "profile.view", "profile.edit",
        "master_requests.create", "master_requests.view_own", "master_requests.edit_own", "master_requests.submit", "master_requests.cancel",
        "product_prices.view",
        "nearby.view",
    ],
}

DEFAULT_FIELDS = [
    ("no", "No", FieldType.NUMBER, None, "Retail Outlet", OptionsSource.STATIC),
    ("retail_name", "Retail Name", FieldType.TEXT, "retailer.name", "Retail Outlet", OptionsSource.RETAILER_MASTER),
    ("retail_contact_no", "Retail Contact No", FieldType.PHONE, "retailer.phone", "Retail Outlet", OptionsSource.RETAILER_MASTER),
    ("area", "Area", FieldType.DROPDOWN, "territory.area", "Retail Outlet", OptionsSource.TERRITORY_MASTER),
    ("competitor_1", "Competitor 1", FieldType.DROPDOWN, "competitor.1.name", "Competitor Pricing", OptionsSource.COMPETITOR_MASTER),
    ("mrp_1", "MRP", FieldType.CURRENCY, "competitor.1.mrp", "Competitor Pricing", OptionsSource.COMPETITOR_MASTER),
    ("competitor_2", "Competitor 2", FieldType.DROPDOWN, "competitor.2.name", "Competitor Pricing", OptionsSource.COMPETITOR_MASTER),
    ("mrp_2", "MRP", FieldType.CURRENCY, "competitor.2.mrp", "Competitor Pricing", OptionsSource.COMPETITOR_MASTER),
    ("competitor_3", "Competitor 3", FieldType.DROPDOWN, "competitor.3.name", "Competitor Pricing", OptionsSource.COMPETITOR_MASTER),
    ("mrp_3", "MRP", FieldType.CURRENCY, "competitor.3.mrp", "Competitor Pricing", OptionsSource.COMPETITOR_MASTER),
    ("new_dr_name", "New Dr. Name", FieldType.TEXT, "doctor.name", "New Doctor", OptionsSource.DOCTOR_MASTER),
    ("doctor_code", "Doctor Code", FieldType.TEXT, "doctor.code", "New Doctor", OptionsSource.STATIC),
    ("doctor_phone", "Doctor Phone", FieldType.PHONE, "doctor.phone", "New Doctor", OptionsSource.STATIC),
    ("speciality", "Speciality", FieldType.DROPDOWN, "doctor.speciality", "New Doctor", OptionsSource.SPECIALITY_MASTER),
    ("degree", "Degree", FieldType.DROPDOWN, "doctor.degree", "New Doctor", OptionsSource.DEGREE_MASTER),
    ("hospital_clinic_name", "Hospital/Clinic Name", FieldType.TEXT, "hospital.name", "Hospital / Clinic", OptionsSource.HOSPITAL_MASTER),
]


async def seed() -> None:
    async for db in get_db():
        company = await db.scalar(select(Company).where(Company.code == "DEMO"))
        if not company:
            company = Company(name="Demo Medical Company", code="DEMO")
            db.add(company)
            await db.flush()

        permission_rows: dict[str, Permission] = {}
        for code in sorted({code for codes in DEFAULT_PERMISSION_MAP.values() for code in codes}):
            permission = await db.scalar(select(Permission).where(Permission.code == code))
            if not permission:
                permission = Permission(code=code, description=code.replace(".", " ").replace("_", " ").title())
                db.add(permission)
                await db.flush()
            permission_rows[code] = permission

        roles = {}
        for code, name in [
            (RoleCode.SUPER_ADMIN.value, "Super Admin"),
            (RoleCode.ADMIN.value, "Admin"),
            (RoleCode.MANAGER.value, "Manager"),
            (RoleCode.FIELD_STAFF.value, "Field Staff/MR"),
        ]:
            role = await db.scalar(select(Role).where(Role.company_id == company.id, Role.code == code))
            if not role:
                role = Role(company_id=company.id, code=code, name=name)
                db.add(role)
                await db.flush()
            existing_codes = {permission.code for permission in role.permissions}
            for permission_code in DEFAULT_PERMISSION_MAP.get(code, []):
                if permission_code not in existing_codes:
                    role.permissions.append(permission_rows[permission_code])
            roles[code] = role

        if not await db.scalar(select(User).where(User.email == "admin@rcpa.local")):
            db.add(User(company_id=company.id, role_id=roles[RoleCode.SUPER_ADMIN.value].id, name="RCPA Admin", email="admin@rcpa.local", phone="9999999999", hashed_password=hash_password("admin123")))

        for product_name in PRODUCTS:
            product = await db.scalar(select(Product).where(Product.company_id == company.id, Product.name == product_name, Product.is_deleted.is_(False)))
            if not product:
                product = Product(company_id=company.id, name=product_name, sku=product_name.upper().replace(" ", "-"))
                db.add(product)
                await db.flush()
            template = await db.scalar(select(SurveyTemplate).where(SurveyTemplate.company_id == company.id, SurveyTemplate.product_id == product.id, SurveyTemplate.is_deleted.is_(False)))
            if not template:
                template = SurveyTemplate(company_id=company.id, product_id=product.id, name=f"{product_name} RCPA Template", target_count=40)
                db.add(template)
                await db.flush()

            existing_fields = {field.field_key: field for field in template.fields}
            for idx, (key, label, field_type, mapping, section, source) in enumerate(DEFAULT_FIELDS, start=1):
                field = existing_fields.get(key)
                if field:
                    field.label = label
                    field.field_type = field_type
                    field.auto_master_mapping = mapping
                    field.section = section
                    field.options_source = source
                    field.sort_order = idx
                    field.required = key in {"retail_name", "area"}
                    field.is_active = True
                else:
                    db.add(SurveyTemplateField(template_id=template.id, field_key=key, label=label, field_type=field_type, required=key in {"retail_name", "area"}, sort_order=idx, options_source=source, auto_master_mapping=mapping, section=section, is_active=True))

        await db.commit()
        print("Seed complete. Login: admin@rcpa.local / admin123")


if __name__ == "__main__":
    asyncio.run(seed())
