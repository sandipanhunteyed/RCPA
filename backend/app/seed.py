import asyncio

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.master import Product
from app.models.survey import FieldType, OptionsSource, SurveyTemplate, SurveyTemplateField
from app.models.user import Company, Permission, Role, RoleCode, User

PRODUCTS = ["Absolvit LC", "Absoliv", "Doremax", "Quoraheal"]

DEFAULT_FIELDS = [
    ("no", "No", FieldType.NUMBER, None, "Retail Outlet"),
    ("retail_name", "Retail Name", FieldType.TEXT, "retailer.name", "Retail Outlet"),
    ("retail_contact_no", "Retail Contact No", FieldType.PHONE, "retailer.phone", "Retail Outlet"),
    ("area", "Area", FieldType.DROPDOWN, "territory.area", "Retail Outlet"),
    ("competitor_1", "Competitor 1", FieldType.DROPDOWN, "competitor.1.name", "Competitor Pricing"),
    ("mrp_1", "MRP", FieldType.CURRENCY, "competitor.1.mrp", "Competitor Pricing"),
    ("competitor_2", "Competitor 2", FieldType.DROPDOWN, "competitor.2.name", "Competitor Pricing"),
    ("mrp_2", "MRP", FieldType.CURRENCY, "competitor.2.mrp", "Competitor Pricing"),
    ("competitor_3", "Competitor 3", FieldType.DROPDOWN, "competitor.3.name", "Competitor Pricing"),
    ("mrp_3", "MRP", FieldType.CURRENCY, "competitor.3.mrp", "Competitor Pricing"),
    ("new_dr_name", "New Dr. Name", FieldType.TEXT, "doctor.name", "New Doctor"),
    ("speciality", "Speciality", FieldType.DROPDOWN, "doctor.speciality", "New Doctor"),
    ("degree", "Degree", FieldType.DROPDOWN, "doctor.degree", "New Doctor"),
    ("hospital_clinic_name", "Hospital/Clinic Name", FieldType.TEXT, "hospital.name", "Hospital / Clinic"),
]


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        company = await db.scalar(select(Company).where(Company.code == "DEMO"))
        if not company:
            company = Company(name="Demo Medical Company", code="DEMO")
            db.add(company)
            await db.flush()

        for code in ["masters.manage", "templates.manage", "entries.review", "exports.read", "dashboard.read"]:
            if not await db.scalar(select(Permission).where(Permission.code == code)):
                db.add(Permission(code=code, description=code.replace(".", " ").title()))
        await db.flush()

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
            if template:
                continue
            template = SurveyTemplate(company_id=company.id, product_id=product.id, name=f"{product_name} RCPA Template", target_count=40)
            db.add(template)
            await db.flush()
            for idx, (key, label, field_type, mapping, section) in enumerate(DEFAULT_FIELDS, start=1):
                source = OptionsSource.STATIC
                if key == "area":
                    source = OptionsSource.TERRITORY_MASTER
                elif key.startswith("competitor"):
                    source = OptionsSource.COMPETITOR_MASTER
                elif key == "speciality":
                    source = OptionsSource.SPECIALITY_MASTER
                elif key == "degree":
                    source = OptionsSource.DEGREE_MASTER
                db.add(SurveyTemplateField(template_id=template.id, field_key=key, label=label, field_type=field_type, required=key in {"retail_name", "area"}, sort_order=idx, options_source=source, auto_master_mapping=mapping, section=section, is_active=True))

        await db.commit()
        print("Seed complete. Login: admin@rcpa.local / admin123")


if __name__ == "__main__":
    asyncio.run(seed())
