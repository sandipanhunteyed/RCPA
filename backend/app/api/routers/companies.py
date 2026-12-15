import csv
import uuid
from datetime import date
from io import StringIO
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.core.entitlements import ALL_SAAS_MODULES
from app.core.security import hash_password
from app.models.audit import AuditLog
from app.models.master import Doctor, Retailer
from app.models.retailer_visit import RetailerVisit
from app.models.user import Company, Permission, Role, RoleCode, User
from app.models.visit_template import VisitTemplate
from app.repositories.base import Repository
from app.schemas.common import BaseRead, Page
from app.seed import DEFAULT_PERMISSION_MAP
from app.services.audit_service import audit
from app.services.master_csv_service import import_metadata_payload, sample_csv_response
from app.services.master_import_service import load_csv_rows, make_summary, normalize_headers, validate_headers
from app.services.visit_template_service import _seed_sections

router = APIRouter(prefix="/companies", tags=["companies"])
repo = Repository(Company)


class CompanyCreate(BaseModel):
    name: str
    code: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst: str | None = None
    pan: str | None = None
    website: str | None = None
    logo_url: str | None = None
    brand_tagline: str | None = None
    primary_color: str | None = None
    is_tenant: bool = False
    is_active: bool = True


class CompanyUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst: str | None = None
    pan: str | None = None
    website: str | None = None
    logo_url: str | None = None
    brand_tagline: str | None = None
    primary_color: str | None = None
    is_tenant: bool | None = None
    subscription_plan: str | None = None
    subscription_status: str | None = None
    subscription_start_date: date | None = None
    subscription_expiry_date: date | None = None
    user_limit: int | None = None
    storage_limit_mb: int | None = None
    enabled_modules: list[str] | None = None
    feature_flags: dict[str, Any] | None = None
    is_active: bool | None = None


class CompanyRead(BaseRead):
    name: str
    code: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    gst: str | None = None
    pan: str | None = None
    website: str | None = None
    logo_url: str | None = None
    brand_tagline: str | None = None
    primary_color: str | None = None
    is_tenant: bool = False
    owner_company_id: uuid.UUID | None = None
    subscription_plan: str = "standard"
    subscription_status: str = "active"
    subscription_start_date: date | None = None
    subscription_expiry_date: date | None = None
    user_limit: int = 50
    storage_limit_mb: int = 1024
    enabled_modules: list[str] = []
    feature_flags: dict[str, Any] = {}


class TenantOnboardRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    code: str | None = Field(default=None, max_length=40)
    phone: str | None = Field(default=None, max_length=32)
    email: str | None = Field(default=None, max_length=180)
    address: str | None = Field(default=None, max_length=500)
    gst: str | None = Field(default=None, max_length=60)
    pan: str | None = Field(default=None, max_length=20)
    website: str | None = Field(default=None, max_length=255)
    brand_tagline: str | None = Field(default=None, max_length=120)
    primary_color: str | None = Field(default="#2563EB", max_length=20)
    subscription_plan: str = Field(default="standard", max_length=40)
    subscription_start_date: date | None = None
    subscription_expiry_date: date | None = None
    user_limit: int = Field(default=50, ge=1, le=10000)
    storage_limit_mb: int = Field(default=1024, ge=100, le=1000000)
    enabled_modules: list[str] = Field(default_factory=lambda: list(ALL_SAAS_MODULES))
    admin_name: str = Field(min_length=2, max_length=120)
    admin_email: str = Field(min_length=4, max_length=180)
    admin_phone: str | None = Field(default=None, max_length=32)
    admin_password: str = Field(min_length=6, max_length=128)


class TenantOnboardResponse(BaseModel):
    company: CompanyRead
    admin_user_id: uuid.UUID
    admin_email: str


class TenantAdminPasswordReset(BaseModel):
    password: str = Field(min_length=6, max_length=128)


class TenantSubscriptionUpdate(BaseModel):
    subscription_plan: str = Field(min_length=2, max_length=40)
    subscription_status: str = Field(pattern=r"^(active|trial|suspended|expired)$")
    subscription_start_date: date | None = None
    subscription_expiry_date: date | None = None
    user_limit: int = Field(ge=1, le=10000)
    storage_limit_mb: int = Field(default=1024, ge=100, le=1000000)
    enabled_modules: list[str] = Field(default_factory=lambda: list(ALL_SAAS_MODULES))
    feature_flags: dict[str, Any] = {}


class TenantStatusUpdate(BaseModel):
    is_active: bool
    subscription_status: str | None = Field(default=None, pattern=r"^(active|trial|suspended|expired)$")


class TenantAdminUpsertRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=4, max_length=180)
    phone: str | None = Field(default=None, max_length=32)
    password: str | None = Field(default=None, min_length=6, max_length=128)
    is_active: bool = True


def _read_company(item: Company) -> dict:
    return CompanyRead.model_validate(item).model_dump(mode="json")


def _csv_response(filename: str, rows: list[dict]) -> Response:
    buffer = StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["id", "name", "code", "is_active"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response("\ufeff" + buffer.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f"attachment; filename={filename}"})


async def _run_company_import(content: str, db: AsyncSession, user: User, persist: bool) -> dict[str, Any]:
    headers, rows = load_csv_rows(content)
    header_errors = validate_headers("companies", headers)
    if header_errors:
        return make_summary(len(rows), 0, 0, 0, 0, len(header_errors), header_errors)

    created = 0
    updated = 0
    skipped = 0
    failed = 0
    valid_rows = 0
    errors: list[dict[str, Any]] = []

    for index, source_row in enumerate(rows, start=2):
        row = normalize_headers(source_row)
        if not any(value for value in row.values()):
            skipped += 1
            continue
        payload = {
            "name": (row.get("name") or "").strip(),
            "code": (row.get("code") or "").strip() or None,
            "phone": (row.get("phone") or "").strip() or None,
            "email": (row.get("email") or "").strip() or None,
            "address": (row.get("address") or "").strip() or None,
            "gst": (row.get("gst") or "").strip() or None,
            "pan": (row.get("pan") or "").strip() or None,
            "website": (row.get("website") or "").strip() or None,
            "is_active": str(row.get("is_active", "true")).lower() not in {"false", "0", "no", "inactive"},
        }
        try:
            validated = CompanyCreate.model_validate(payload).model_dump(mode="json")
        except ValidationError as exc:
            failed += 1
            errors.append({"row": index, "field": "row", "message": str(exc)})
            continue
        existing = None
        if validated.get("code"):
            existing = await db.scalar(select(Company).where(Company.code == validated["code"], Company.is_deleted.is_(False)))
        if existing is None:
            existing = await db.scalar(select(Company).where(Company.name.ilike(validated["name"]), Company.is_deleted.is_(False)))

        valid_rows += 1
        if existing:
            updated += 1
        else:
            created += 1

        if not persist:
            continue

        savepoint = await db.begin_nested()
        try:
            if existing:
                existing.name = validated["name"]
                existing.code = validated.get("code") or existing.code
                existing.phone = validated.get("phone") or existing.phone
                existing.email = validated.get("email") or existing.email
                existing.address = validated.get("address") or existing.address
                existing.gst = validated.get("gst") or existing.gst
                existing.pan = validated.get("pan") or existing.pan
                existing.website = validated.get("website") or existing.website
                existing.is_active = validated["is_active"]
            else:
                db.add(Company(**validated))
            await db.flush()
            await savepoint.commit()
        except Exception as exc:  # pragma: no cover - defensive database safeguard
            await savepoint.rollback()
            failed += 1
            valid_rows -= 1
            if existing:
                updated -= 1
            else:
                created -= 1
            errors.append({"row": index, "field": "row", "message": str(exc)})

    return make_summary(len(rows), valid_rows, created, updated, skipped, failed, errors)


def _is_super_admin(user: User) -> bool:
    return bool(user.role and user.role.code == RoleCode.SUPER_ADMIN.value)


def _assert_can_manage_company_record(user: User, item: Company) -> None:
    if _is_super_admin(user):
        return
    assert_role(user, RoleCode.ADMIN)
    if item.is_tenant:
        if item.id != user.company_id:
            raise HTTPException(403, "Cannot access or modify another tenant company")
        return
    if item.owner_company_id is not None and item.owner_company_id != user.company_id:
        raise HTTPException(403, "Cannot access or modify another company's manufacturer record")


async def _list_scoped_companies(
    db: AsyncSession,
    user: User,
    params: ListParams,
    is_tenant: bool | None = None,
    limit: int | None = None,
) -> tuple[list[Company], int]:
    stmt = select(Company)
    if not _is_super_admin(user):
        # Company admins/users see ONLY their own tenant company + shared/private non-tenant
        # manufacturer records, never other SaaS tenants.
        stmt = stmt.where(
            or_(
                Company.id == user.company_id,
                (Company.is_tenant.is_(False)) & (or_(Company.owner_company_id.is_(None), Company.owner_company_id == user.company_id)),
            )
        )
    if is_tenant is not None:
        stmt = stmt.where(Company.is_tenant.is_(is_tenant))
    if params.is_deleted is not None:
        stmt = stmt.where(Company.is_deleted.is_(params.is_deleted))
    else:
        stmt = stmt.where(Company.is_deleted.is_(False))
    if params.is_active is not None:
        stmt = stmt.where(Company.is_active.is_(params.is_active))
    if params.search:
        term = f"%{params.search.strip()}%"
        stmt = stmt.where(or_(Company.name.ilike(term), Company.code.ilike(term), Company.email.ilike(term)))

    total = int((await db.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)
    page_size = limit or params.size
    offset = 0 if limit else (params.page - 1) * params.size
    rows = list((await db.scalars(stmt.order_by(Company.name.asc()).offset(offset).limit(page_size))).all())
    return rows, total


@router.get("", response_model=Page)
async def list_companies(
    is_tenant: bool | None = Query(default=None),
    params: ListParams = Depends(),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    assert_role(user, RoleCode.ADMIN)
    items, total = await _list_scoped_companies(db, user, params, is_tenant=is_tenant)
    return Page(items=[_read_company(item) for item in items], total=total, page=params.page, size=params.size)


@router.get("/export.csv")
async def export_companies(
    is_tenant: bool | None = Query(default=None),
    params: ListParams = Depends(),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Response:
    assert_role(user, RoleCode.ADMIN)
    items, _ = await _list_scoped_companies(db, user, params, is_tenant=is_tenant, limit=5000)
    return _csv_response("companies.csv", [_read_company(item) for item in items])


@router.get("/sample.csv")
async def sample_companies(user: User = Depends(current_user)) -> Response:
    assert_role(user, RoleCode.ADMIN)
    return sample_csv_response("companies")


@router.get("/import-metadata")
async def company_import_metadata(user: User = Depends(current_user)) -> dict[str, Any]:
    assert_role(user, RoleCode.ADMIN)
    return import_metadata_payload("companies")


@router.post("/bulk-import/preview")
async def preview_company_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
    assert_role(user, RoleCode.ADMIN)
    content = (await file.read()).decode("utf-8-sig")
    return await _run_company_import(content, db, user, persist=False)


@router.post("/bulk-import/commit")
async def commit_company_import(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
    assert_role(user, RoleCode.ADMIN)
    content = (await file.read()).decode("utf-8-sig")
    result = await _run_company_import(content, db, user, persist=True)
    await audit(db, user.company_id, user.id, "companies", None, "bulk_import", after={**result, "filename": file.filename})
    await db.commit()
    return result


@router.post("/bulk-import")
async def bulk_import_companies(file: UploadFile = File(...), db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, Any]:
    return await commit_company_import(file=file, db=db, user=user)


@router.post("/onboard", response_model=TenantOnboardResponse)
async def onboard_tenant_company(data: TenantOnboardRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> TenantOnboardResponse:
    assert_role(user, RoleCode.SUPER_ADMIN)
    existing_company = await db.scalar(select(Company).where(Company.name.ilike(data.name.strip()), Company.is_deleted.is_(False)))
    if existing_company:
        raise HTTPException(409, "A company with this name already exists")
    if data.code:
        existing_code = await db.scalar(select(Company).where(Company.code.ilike(data.code.strip()), Company.is_deleted.is_(False)))
        if existing_code:
            raise HTTPException(409, "A company with this code already exists")
    existing_email = await db.scalar(select(User).where(User.email == data.admin_email.strip().lower(), User.is_deleted.is_(False)))
    if existing_email:
        raise HTTPException(409, "A user with this admin email already exists")

    company = Company(
        name=data.name.strip(),
        code=data.code.strip().upper() if data.code else None,
        phone=data.phone,
        email=data.email,
        address=data.address,
        gst=data.gst,
        pan=data.pan,
        website=data.website,
        brand_tagline=data.brand_tagline or "Pharmaceutical Field Force & RCPA",
        primary_color=data.primary_color or "#2563EB",
        subscription_plan=data.subscription_plan,
        subscription_status="trial" if data.subscription_plan == "trial" else "active",
        subscription_start_date=data.subscription_start_date or date.today(),
        subscription_expiry_date=data.subscription_expiry_date,
        user_limit=data.user_limit,
        storage_limit_mb=data.storage_limit_mb,
        enabled_modules=sorted({m for m in (data.enabled_modules or ALL_SAAS_MODULES) if m in ALL_SAAS_MODULES}),
        is_tenant=True,
        is_active=True,
    )
    db.add(company)
    await db.flush()

    perms_by_code = {p.code: p for p in (await db.scalars(select(Permission))).all()}
    role_specs = [
        (RoleCode.ADMIN.value, "Company Admin", "Full administrative access for this company"),
        (RoleCode.MANAGER.value, "Zonal Manager", "Zonal supervision, approvals, and reporting"),
        (RoleCode.MANAGER.value, "Regional Manager", "Regional supervision, approvals, and reporting"),
        (RoleCode.MANAGER.value, "Area Business Manager", "Area team supervision and approvals"),
        (RoleCode.FIELD_STAFF.value, "Medical Representative", "Field visits, attendance, orders, and requests"),
    ]
    admin_role: Role | None = None
    for code, name, desc in role_specs:
        role = Role(company_id=company.id, name=name, code=code, description=desc, is_active=True)
        if code == RoleCode.ADMIN.value:
            role.permissions = list(perms_by_code.values())
        else:
            role.permissions = [perms_by_code[p] for p in DEFAULT_PERMISSION_MAP.get(code, []) if p in perms_by_code]
        db.add(role)
        if code == RoleCode.ADMIN.value:
            admin_role = role
    await db.flush()

    admin_user = User(
        company_id=company.id,
        role_id=admin_role.id,
        name=data.admin_name.strip(),
        email=data.admin_email.strip().lower(),
        phone=data.admin_phone,
        hashed_password=hash_password(data.admin_password),
        device_lock_enabled=False,
        is_active=True,
    )
    db.add(admin_user)
    await db.flush()

    template = VisitTemplate(
        company_id=company.id,
        name="Standard Retailer Visit",
        description="Default RCPA & Retailer Visit workflow",
        is_default=True,
        is_active=True,
    )
    db.add(template)
    await db.flush()
    _seed_sections(template)

    await audit(
        db,
        company.id,
        user.id,
        "companies",
        company.id,
        "company.onboarded",
        after={"name": company.name, "code": company.code, "admin_email": admin_user.email},
    )
    await db.commit()
    await db.refresh(company)
    return TenantOnboardResponse(
        company=CompanyRead.model_validate(company),
        admin_user_id=admin_user.id,
        admin_email=admin_user.email,
    )


@router.post("", response_model=CompanyRead)
async def create_company(data: CompanyCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    if data.is_tenant:
        assert_role(user, RoleCode.SUPER_ADMIN)
    else:
        assert_role(user, RoleCode.ADMIN)
    payload = data.model_dump()
    if not _is_super_admin(user):
        payload["is_tenant"] = False
        payload["owner_company_id"] = user.company_id
    item = Company(**payload)
    db.add(item)
    await db.flush()
    await audit(db, item.id if item.is_tenant else user.company_id, user.id, "companies", item.id, "create", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(item)
    return item


@router.get("/tenants/overview")
async def tenants_overview(
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[dict[str, Any]]:
    assert_role(user, RoleCode.SUPER_ADMIN)
    tenants = list(
        (await db.scalars(select(Company).where(Company.is_tenant.is_(True), Company.is_deleted.is_(False)).order_by(Company.created_at.desc()))).all()
    )
    result: list[dict[str, Any]] = []
    for t in tenants:
        users_count = int((await db.scalar(select(func.count()).select_from(User).where(User.company_id == t.id, User.is_deleted.is_(False)))) or 0)
        doctors_count = int((await db.scalar(select(func.count()).select_from(Doctor).where(Doctor.company_id == t.id, Doctor.is_deleted.is_(False)))) or 0)
        retailers_count = int((await db.scalar(select(func.count()).select_from(Retailer).where(Retailer.company_id == t.id, Retailer.is_deleted.is_(False)))) or 0)
        visits_count = int((await db.scalar(select(func.count()).select_from(RetailerVisit).where(RetailerVisit.company_id == t.id))) or 0)
        admin_user = await db.scalar(
            select(User)
            .join(Role, Role.id == User.role_id)
            .where(User.company_id == t.id, User.is_deleted.is_(False), Role.code.in_([RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value]))
            .order_by(User.created_at.asc())
            .limit(1)
        )
        result.append(
            {
                **_read_company(t),
                "users_count": users_count,
                "doctors_count": doctors_count,
                "retailers_count": retailers_count,
                "visits_count": visits_count,
                "admin_user": (
                    {
                        "id": str(admin_user.id),
                        "name": admin_user.name,
                        "email": admin_user.email,
                        "phone": admin_user.phone,
                        "is_active": admin_user.is_active,
                    }
                    if admin_user
                    else None
                ),
            }
        )
    return result


@router.post("/{item_id}/subscription", response_model=CompanyRead)
async def update_tenant_subscription(
    item_id: uuid.UUID,
    data: TenantSubscriptionUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Company:
    assert_role(user, RoleCode.SUPER_ADMIN)
    company = await repo.get(db, item_id)
    if not company or not company.is_tenant:
        raise HTTPException(404, "Tenant company not found")
    company.subscription_plan = data.subscription_plan
    company.subscription_status = data.subscription_status
    company.subscription_start_date = data.subscription_start_date
    company.subscription_expiry_date = data.subscription_expiry_date
    company.user_limit = data.user_limit
    company.storage_limit_mb = data.storage_limit_mb
    company.enabled_modules = sorted({m for m in data.enabled_modules if m in ALL_SAAS_MODULES})
    company.feature_flags = data.feature_flags
    company.is_active = data.subscription_status not in {"suspended", "expired"}
    await audit(db, company.id, user.id, "companies", company.id, "subscription.updated", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(company)
    return company


@router.post("/{item_id}/status", response_model=CompanyRead)
async def update_tenant_status(
    item_id: uuid.UUID,
    data: TenantStatusUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Company:
    assert_role(user, RoleCode.SUPER_ADMIN)
    company = await repo.get(db, item_id)
    if not company or not company.is_tenant:
        raise HTTPException(404, "Tenant company not found")
    if company.id == user.company_id and not data.is_active:
        raise HTTPException(422, "Cannot suspend your own platform admin company")
    company.is_active = data.is_active
    company.subscription_status = data.subscription_status or ("active" if data.is_active else "suspended")
    await audit(db, company.id, user.id, "companies", company.id, "status.updated", after={"is_active": company.is_active, "subscription_status": company.subscription_status})
    await db.commit()
    await db.refresh(company)
    return company


@router.post("/{item_id}/admin")
async def upsert_tenant_admin(
    item_id: uuid.UUID,
    data: TenantAdminUpsertRequest,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, Any]:
    assert_role(user, RoleCode.SUPER_ADMIN)
    company = await repo.get(db, item_id)
    if not company or not company.is_tenant:
        raise HTTPException(404, "Tenant company not found")
    admin_user = await db.scalar(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.company_id == item_id, User.is_deleted.is_(False), Role.code == RoleCode.ADMIN.value)
        .order_by(User.created_at.asc())
        .limit(1)
    )
    if admin_user:
        admin_user.name = data.name.strip()
        admin_user.email = data.email.strip().lower()
        admin_user.phone = data.phone
        admin_user.is_active = data.is_active
        if data.password:
            admin_user.hashed_password = hash_password(data.password)
        action = "tenant_admin.updated"
    else:
        if not data.password:
            raise HTTPException(422, "Password is required when creating a new Tenant Admin")
        admin_role = await db.scalar(select(Role).where(Role.company_id == item_id, Role.code == RoleCode.ADMIN.value, Role.is_deleted.is_(False)))
        if not admin_role:
            raise HTTPException(422, "Company Admin role not found for this tenant")
        admin_user = User(
            company_id=item_id,
            role_id=admin_role.id,
            name=data.name.strip(),
            email=data.email.strip().lower(),
            phone=data.phone,
            hashed_password=hash_password(data.password),
            device_lock_enabled=False,
            is_active=data.is_active,
        )
        db.add(admin_user)
        await db.flush()
        action = "tenant_admin.created"
    await audit(db, item_id, user.id, "users", admin_user.id, action, after={"email": admin_user.email, "is_active": admin_user.is_active})
    await db.commit()
    return {"id": str(admin_user.id), "name": admin_user.name, "email": admin_user.email, "phone": admin_user.phone, "is_active": admin_user.is_active}


@router.post("/{item_id}/reset-admin-password")
async def reset_tenant_admin_password(
    item_id: uuid.UUID,
    data: TenantAdminPasswordReset,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, str]:
    assert_role(user, RoleCode.SUPER_ADMIN)
    company = await repo.get(db, item_id)
    if not company or not company.is_tenant:
        raise HTTPException(404, "Tenant company not found")
    admin_user = await db.scalar(
        select(User)
        .join(Role, Role.id == User.role_id)
        .where(User.company_id == item_id, User.is_deleted.is_(False), Role.code.in_([RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value]))
        .order_by(User.created_at.asc())
        .limit(1)
    )
    if not admin_user:
        raise HTTPException(404, "No admin user found for this tenant company")
    admin_user.hashed_password = hash_password(data.password)
    await audit(db, item_id, user.id, "users", admin_user.id, "tenant_admin_password_reset", after={"admin_email": admin_user.email})
    await db.commit()
    return {"ok": "true", "admin_email": admin_user.email}


@router.get("/{item_id}", response_model=CompanyRead)
async def get_company(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    item = await repo.get(db, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    if item.id != user.company_id:
        _assert_can_manage_company_record(user, item)
    return item


@router.patch("/{item_id}", response_model=CompanyRead)
async def update_company(item_id: uuid.UUID, data: CompanyUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    item = await repo.get(db, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    _assert_can_manage_company_record(user, item)
    before = _read_company(item)
    values = data.model_dump(exclude_unset=True)
    if not _is_super_admin(user):
        values.pop("is_tenant", None)
        values.pop("subscription_plan", None)
        values.pop("subscription_status", None)
        values.pop("subscription_start_date", None)
        values.pop("subscription_expiry_date", None)
        values.pop("user_limit", None)
        values.pop("storage_limit_mb", None)
        values.pop("enabled_modules", None)
        values.pop("feature_flags", None)
    for key, value in values.items():
        setattr(item, key, value)
    await audit(db, item.id if item.is_tenant else user.company_id, user.id, "companies", item.id, "update", before=before, after=values)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{item_id}")
async def delete_company(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    item = await repo.get(db, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    if item.is_tenant:
        assert_role(user, RoleCode.SUPER_ADMIN)
        if item.id == user.company_id:
            raise HTTPException(422, "Cannot delete your own active tenant company")
    else:
        _assert_can_manage_company_record(user, item)
    item.is_deleted = True
    item.is_active = False
    await audit(db, item.id if item.is_tenant else user.company_id, user.id, "companies", item.id, "delete")
    await db.commit()
    return {"ok": True}


@router.post("/{item_id}/restore", response_model=CompanyRead)
async def restore_company(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Company:
    item = await db.get(Company, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    if item.is_tenant:
        assert_role(user, RoleCode.SUPER_ADMIN)
    else:
        _assert_can_manage_company_record(user, item)
    item.is_deleted = False
    item.is_active = True
    await audit(db, item.id if item.is_tenant else user.company_id, user.id, "companies", item.id, "restore")
    await db.commit()
    await db.refresh(item)
    return item


@router.get("/{item_id}/audit")
async def audit_history(item_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    item = await db.get(Company, item_id)
    if not item:
        raise HTTPException(404, "Company not found")
    _assert_can_manage_company_record(user, item)
    rows = list((await db.scalars(select(AuditLog).where(AuditLog.entity_type == "companies", AuditLog.entity_id == item_id).order_by(AuditLog.created_at.desc()).limit(100))).all())
    items = [{"id": str(row.id), "action": row.action, "actor_id": str(row.actor_id) if row.actor_id else None, "before": row.before, "after": row.after, "created_at": row.created_at.isoformat()} for row in rows]
    return Page(items=items, total=len(items), page=1, size=100)


@router.post("/{source_id}/merge/{target_id}")
async def merge_company(source_id: uuid.UUID, target_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    if source_id == target_id:
        raise HTTPException(422, "Source and target must be different")
    source = await repo.get(db, source_id)
    target = await repo.get(db, target_id)
    if not source or not target:
        raise HTTPException(404, "Company not found")
    if source.is_tenant or target.is_tenant:
        assert_role(user, RoleCode.SUPER_ADMIN)
    else:
        _assert_can_manage_company_record(user, source)
    source.is_deleted = True
    source.is_active = False
    await audit(db, source.id if source.is_tenant else user.company_id, user.id, "companies", source.id, "merge_duplicate", after={"target_id": str(target.id)})
    await db.commit()
    return {"ok": True}
