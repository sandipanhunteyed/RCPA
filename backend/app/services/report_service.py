from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, time
from decimal import Decimal
from typing import Any, Callable
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.attendance import Attendance
from app.models.master import Degree, Doctor, Hospital, Product, Retailer, Speciality, Territory
from app.models.order import Order, OrderStatus
from app.models.retailer_visit import RetailerVisit, VisitStatus
from app.models.survey import SurveyEntry, SurveyTemplate
from app.models.user import Role, User
from app.schemas.report import ReportCatalogItem, ReportColumn, ReportResult, ReportSummaryCard
from app.services.audit_service import audit
from app.services.survey_entry_summary_service import serialize_entries

DISPLAY_TZ = ZoneInfo("Asia/Kolkata")
REPORT_PERMISSION = "reports.view"


@dataclass(frozen=True)
class ReportDefinition:
    key: str
    title: str
    description: str
    category: str
    available_filters: list[str]
    supported_exports: list[str]
    handler: str


REPORT_DEFINITIONS: list[ReportDefinition] = [
    ReportDefinition("survey_entry_summary", "Survey Entry Summary", "Product-wise overview of all captured survey entries and statuses.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status", "search"], ["csv", "xlsx", "pdf"], "survey_entry_summary"),
    ReportDefinition("daily_survey_report", "Daily Survey Report", "Daily submission trend using live survey activity.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status"], ["csv", "xlsx", "pdf"], "daily_survey_report"),
    ReportDefinition("monthly_survey_report", "Monthly Survey Report", "Month-wise survey volume and field coverage.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status"], ["csv", "xlsx", "pdf"], "monthly_survey_report"),
    ReportDefinition("product_wise_survey_report", "Product-wise Survey Report", "Coverage and submission counts grouped by product.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status", "search"], ["csv", "xlsx", "pdf"], "product_wise_survey_report"),
    ReportDefinition("status_wise_survey_report", "Status-wise Survey Report", "Submission status distribution across captured records.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id"], ["csv", "xlsx", "pdf"], "status_wise_survey_report"),
    ReportDefinition("user_wise_survey_report", "User-wise Survey Report", "Survey contributions by team member.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status", "search"], ["csv", "xlsx", "pdf"], "user_wise_survey_report"),
    ReportDefinition("territory_wise_survey_report", "Territory-wise Survey Report", "Survey activity grouped by area and territory.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status", "search"], ["csv", "xlsx", "pdf"], "territory_wise_survey_report"),
    ReportDefinition("retailer_coverage_report", "Retailer Coverage Report", "Retailer coverage built from live survey submissions.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "retailer_coverage_report"),
    ReportDefinition("doctor_coverage_report", "Doctor Coverage Report", "Doctor coverage and linked survey activity.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_coverage_report"),
    ReportDefinition("hospital_coverage_report", "Hospital Coverage Report", "Hospital and clinic coverage from survey data.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "hospital_coverage_report"),
    ReportDefinition("survey_field_completion_report", "Survey Field Completion Report", "Field completion depth for each survey entry.", "Survey Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "status", "search"], ["csv", "xlsx", "pdf"], "survey_field_completion_report"),
    ReportDefinition("doctor_master_report", "Doctor Master Report", "Active doctor master with speciality, degree, hospital and contact details.", "Doctor Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_master_report"),
    ReportDefinition("doctor_by_speciality", "Doctor by Speciality", "Distribution of doctors by speciality.", "Doctor Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_by_speciality"),
    ReportDefinition("doctor_by_degree", "Doctor by Degree", "Distribution of doctors by degree.", "Doctor Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_by_degree"),
    ReportDefinition("doctor_by_hospital", "Doctor by Hospital", "Distribution of doctors by hospital or clinic.", "Doctor Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_by_hospital"),
    ReportDefinition("doctor_by_territory", "Doctor by Territory", "Distribution of doctors by area and territory.", "Doctor Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_by_territory"),
    ReportDefinition("doctor_contact_completeness", "Doctor Contact Completeness", "Doctor records with phone and email completeness status.", "Doctor Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "doctor_contact_completeness"),
    ReportDefinition("doctor_survey_coverage", "Doctor Survey Coverage", "Doctor records matched against survey submissions.", "Doctor Reports", ["territory_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "doctor_survey_coverage"),
    ReportDefinition("retailer_master_report", "Retailer Master Report", "Active retailer master with territory and contact details.", "Retailer Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "retailer_master_report"),
    ReportDefinition("retailer_by_territory", "Retailer by Territory", "Retailer distribution by area and territory.", "Retailer Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "retailer_by_territory"),
    ReportDefinition("retailer_contact_completeness", "Retailer Contact Completeness", "Retailer records with phone completeness status.", "Retailer Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "retailer_contact_completeness"),
    ReportDefinition("retailer_survey_coverage", "Retailer Survey Coverage", "Retailer records matched against survey submissions.", "Retailer Reports", ["territory_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "retailer_survey_coverage"),
    ReportDefinition("hospital_master_report", "Hospital Master Report", "Active hospital and clinic master with territory mapping.", "Hospital Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "hospital_master_report"),
    ReportDefinition("hospital_by_territory", "Hospital by Territory", "Hospital distribution by territory.", "Hospital Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "hospital_by_territory"),
    ReportDefinition("hospital_contact_completeness", "Hospital Contact Completeness", "Hospital records with address completeness.", "Hospital Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "hospital_contact_completeness"),
    ReportDefinition("hospital_survey_coverage", "Hospital Survey Coverage", "Hospital records matched against survey submissions.", "Hospital Reports", ["territory_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "hospital_survey_coverage"),
    ReportDefinition("product_master_report", "Product Master Report", "Active product master with SKU and template linkage.", "Product Reports", ["search"], ["csv", "xlsx", "pdf"], "product_master_report"),
    ReportDefinition("product_survey_coverage", "Product Survey Coverage", "Survey volume and unique business coverage by product.", "Product Reports", ["date_from", "date_to", "product_id", "user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "product_survey_coverage"),
    ReportDefinition("product_completion_summary", "Product Completion Summary", "Target versus submitted completion for each product template.", "Product Reports", ["product_id", "search"], ["csv", "xlsx", "pdf"], "product_completion_summary"),
    ReportDefinition("territory_master_report", "Territory Master Report", "Area and geographic hierarchy from the territory master.", "Territory Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "territory_master_report"),
    ReportDefinition("area_wise_survey_report", "Area-wise Survey Report", "Survey activity grouped by area.", "Territory Reports", ["date_from", "date_to", "territory_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "area_wise_survey_report"),
    ReportDefinition("city_wise_survey_report", "City-wise Survey Report", "Survey activity grouped by city.", "Territory Reports", ["date_from", "date_to", "territory_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "city_wise_survey_report"),
    ReportDefinition("district_wise_survey_report", "District-wise Survey Report", "Survey activity grouped by district.", "Territory Reports", ["date_from", "date_to", "territory_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "district_wise_survey_report"),
    ReportDefinition("state_wise_survey_report", "State-wise Survey Report", "Survey activity grouped by state.", "Territory Reports", ["date_from", "date_to", "territory_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "state_wise_survey_report"),
    ReportDefinition("territory_coverage_summary", "Territory Coverage Summary", "Master and survey coverage summary by territory.", "Territory Reports", ["territory_id", "search"], ["csv", "xlsx", "pdf"], "territory_coverage_summary"),
    ReportDefinition("user_activity_report", "User Activity Report", "Team user directory enriched with survey activity.", "User & Productivity Reports", ["user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "user_activity_report"),
    ReportDefinition("user_wise_survey_count", "User-wise Survey Count", "Submission counts grouped by user.", "User & Productivity Reports", ["date_from", "date_to", "user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "user_wise_survey_count"),
    ReportDefinition("daily_user_productivity", "Daily User Productivity", "Day-wise productivity by field staff and managers.", "User & Productivity Reports", ["date_from", "date_to", "user_id", "territory_id"], ["csv", "xlsx", "pdf"], "daily_user_productivity"),
    ReportDefinition("monthly_user_productivity", "Monthly User Productivity", "Month-wise productivity trend by user.", "User & Productivity Reports", ["date_from", "date_to", "user_id", "territory_id"], ["csv", "xlsx", "pdf"], "monthly_user_productivity"),
    ReportDefinition("role_wise_user_report", "Role-wise User Report", "Role-level user and activation distribution.", "User & Productivity Reports", ["search"], ["csv", "xlsx", "pdf"], "role_wise_user_report"),
    ReportDefinition("permission_assignment_report", "Permission Assignment Report", "Role-wise permission assignments from the live RBAC matrix.", "User & Productivity Reports", ["search"], ["csv", "xlsx", "pdf"], "permission_assignment_report"),
    ReportDefinition("top_retailers_by_sales", "Top Retailers by Sales", "Retailers ranked by total order value from collected orders.", "Retailer Visit Reports", ["territory_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "top_retailers_by_sales"),
    ReportDefinition("top_doctors_by_prescriptions", "Top Doctors by Prescriptions", "Doctors ranked by estimated prescription volume from submitted visits.", "Doctor Reports", ["territory_id", "product_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "top_doctors_by_prescriptions"),
    ReportDefinition("top_employees_by_sales", "Top Employees (MRs) by Sales", "Field staff ranked by total order value collected.", "User & Productivity Reports", ["territory_id", "user_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "top_employees_by_sales"),
    ReportDefinition("attendance_report", "Attendance Report", "Daily attendance records with punch times and status.", "Attendance Reports", ["user_id", "territory_id", "status", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "attendance_report"),
    ReportDefinition("orders_report", "Orders Report", "Every order collected from field visits and its current status.", "Order Reports", ["territory_id", "user_id", "status", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "orders_report"),
]
REPORT_INDEX = {item.key: item for item in REPORT_DEFINITIONS}


def _definition_or_404(report_key: str) -> ReportDefinition:
    definition = REPORT_INDEX.get(report_key)
    if not definition:
        raise KeyError(report_key)
    return definition


def _matches(value: Any, search: str) -> bool:
    return search in str(value or "").lower()


def _filter_rows(rows: list[dict[str, Any]], search: str | None) -> list[dict[str, Any]]:
    needle = (search or "").strip().lower()
    if not needle:
        return rows
    return [row for row in rows if any(_matches(value, needle) for value in row.values())]


def _page(rows: list[dict[str, Any]], page: int, size: int) -> tuple[list[dict[str, Any]], int]:
    total = len(rows)
    start = (page - 1) * size
    return rows[start:start + size], total


def _local_label(dt: datetime | None, *, kind: str = "day") -> str:
    if not dt:
        return "Unknown"
    local = dt.astimezone(DISPLAY_TZ)
    if kind == "month":
        return local.strftime("%b %Y")
    return local.strftime("%d-%m-%Y")


def _summary_card(label: str, value: Any, helper: str | None = None) -> ReportSummaryCard:
    return ReportSummaryCard(label=label, value=value, helper=helper)


async def _serialized_entries(db: AsyncSession, user: User, filters: dict[str, Any]) -> list[dict[str, Any]]:
    stmt = select(SurveyEntry).options(selectinload(SurveyEntry.values)).where(
        SurveyEntry.company_id == user.company_id,
        SurveyEntry.is_deleted.is_(False),
    )
    if user.role.code == "field_staff":
        stmt = stmt.where(SurveyEntry.submitted_by == user.id)
    if filters.get("product_id"):
        stmt = stmt.where(SurveyEntry.product_id == filters["product_id"])
    if filters.get("user_id"):
        stmt = stmt.where(SurveyEntry.submitted_by == filters["user_id"])
    if filters.get("territory_id"):
        stmt = stmt.where(SurveyEntry.territory_id == filters["territory_id"])
    if filters.get("status"):
        stmt = stmt.where(SurveyEntry.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(SurveyEntry.created_at >= datetime.combine(filters["date_from"], time.min, tzinfo=ZoneInfo("UTC")))
    if filters.get("date_to"):
        stmt = stmt.where(SurveyEntry.created_at <= datetime.combine(filters["date_to"], time.max, tzinfo=ZoneInfo("UTC")))
    entries = list((await db.scalars(stmt.order_by(SurveyEntry.created_at.desc()))).all())
    payloads = await serialize_entries(db, entries)
    search = (filters.get("search") or "").strip().lower()
    if search:
        payloads = [
            item for item in payloads
            if any(_matches(item.get(key), search) for key in [
                "display_reference", "product_name", "retailer_name", "retailer_phone",
                "doctor_name", "doctor_code", "doctor_phone", "submitted_by_name",
                "submitted_by_email", "area_name", "city", "hospital_name"
            ])
        ]
    return payloads


async def _products(db: AsyncSession, user: User) -> list[Product]:
    return list((await db.scalars(select(Product).where(Product.company_id == user.company_id, Product.is_deleted.is_(False)).order_by(Product.name.asc()))).all())


async def _territories(db: AsyncSession, user: User) -> list[Territory]:
    return list((await db.scalars(select(Territory).where(Territory.company_id == user.company_id, Territory.is_deleted.is_(False)).order_by(Territory.area.asc().nullslast(), Territory.name.asc()))).all())


async def _doctors(db: AsyncSession, user: User, territory_id=None) -> list[Doctor]:
    stmt = select(Doctor).where(Doctor.company_id == user.company_id, Doctor.is_deleted.is_(False))
    if territory_id:
        stmt = stmt.where(Doctor.territory_id == territory_id)
    return list((await db.scalars(stmt.order_by(Doctor.name.asc()))).all())


async def _retailers(db: AsyncSession, user: User, territory_id=None) -> list[Retailer]:
    stmt = select(Retailer).where(Retailer.company_id == user.company_id, Retailer.is_deleted.is_(False))
    if territory_id:
        stmt = stmt.where(Retailer.territory_id == territory_id)
    return list((await db.scalars(stmt.order_by(Retailer.name.asc()))).all())


async def _hospitals(db: AsyncSession, user: User, territory_id=None) -> list[Hospital]:
    stmt = select(Hospital).where(Hospital.company_id == user.company_id, Hospital.is_deleted.is_(False))
    if territory_id:
        stmt = stmt.where(Hospital.territory_id == territory_id)
    return list((await db.scalars(stmt.order_by(Hospital.name.asc()))).all())


async def _users(db: AsyncSession, user: User, territory_id=None) -> list[User]:
    stmt = select(User).options(selectinload(User.role)).where(User.company_id == user.company_id, User.is_deleted.is_(False))
    if territory_id:
        stmt = stmt.where(User.territory_id == territory_id)
    return list((await db.scalars(stmt.order_by(User.name.asc()))).all())


async def _roles(db: AsyncSession, user: User) -> list[Role]:
    return list((await db.scalars(select(Role).options(selectinload(Role.permissions)).where(Role.company_id == user.company_id, Role.is_deleted.is_(False)).order_by(Role.name.asc()))).all())


async def _templates(db: AsyncSession, user: User) -> dict[str, SurveyTemplate]:
    templates = list((await db.scalars(select(SurveyTemplate).where(SurveyTemplate.company_id == user.company_id, SurveyTemplate.is_deleted.is_(False)))).all())
    return {str(item.product_id): item for item in templates}


def _sort_rows(rows: list[dict[str, Any]], primary: str, reverse: bool = False) -> list[dict[str, Any]]:
    return sorted(rows, key=lambda row: (row.get(primary) is None, row.get(primary) or ""), reverse=reverse)


async def _survey_entry_summary(db: AsyncSession, user: User, filters: dict[str, Any]):
    entries = await _serialized_entries(db, user, filters)
    counts: dict[str, Counter] = defaultdict(Counter)
    for item in entries:
        bucket = counts[item.get("product_name") or "Unknown"]
        bucket[item.get("status") or "unknown"] += 1
        bucket["total"] += 1
    rows = [{"product": product, "draft": bucket.get("draft", 0), "submitted": bucket.get("submitted", 0), "archived": bucket.get("archived", 0), "total": bucket.get("total", 0)} for product, bucket in counts.items()]
    rows = _sort_rows(rows, "product")
    columns = [ReportColumn(key="product", label="Product"), ReportColumn(key="draft", label="Draft"), ReportColumn(key="submitted", label="Submitted"), ReportColumn(key="archived", label="Archived"), ReportColumn(key="total", label="Total")]
    summary = [
        _summary_card("Total Entries", len(entries)),
        _summary_card("Submitted", sum(1 for item in entries if item.get("status") == "submitted")),
        _summary_card("Draft", sum(1 for item in entries if item.get("status") == "draft")),
        _summary_card("Archived", sum(1 for item in entries if item.get("status") == "archived")),
    ]
    return columns, rows, summary


async def _grouped_entry_report(db: AsyncSession, user: User, filters: dict[str, Any], group_key: str, label: str):
    entries = await _serialized_entries(db, user, filters)
    counts: Counter = Counter()
    for item in entries:
        if group_key == "day":
            key = _local_label(item.get("submitted_at") or item.get("created_at"), kind="day")
        elif group_key == "month":
            key = _local_label(item.get("submitted_at") or item.get("created_at"), kind="month")
        else:
            key = item.get(group_key) or "Unknown"
        counts[key] += 1
    field_key = label.lower().replace(" ", "_").replace("/", "_")
    rows = [{field_key: key, "entries": value} for key, value in counts.items()]
    rows = _sort_rows(rows, field_key)
    columns = [ReportColumn(key=field_key, label=label), ReportColumn(key="entries", label="Entries")]
    summary = [_summary_card("Rows", len(rows)), _summary_card("Total Entries", sum(counts.values()))]
    return columns, rows, summary


async def _coverage_report(db: AsyncSession, user: User, filters: dict[str, Any], entity: str):
    entries = await _serialized_entries(db, user, filters)
    name_key = f"{entity}_name"
    phone_key = f"{entity}_phone"
    counts: dict[str, dict[str, Any]] = {}
    for item in entries:
        name = item.get(name_key) or "Unknown"
        bucket = counts.setdefault(name, {"name": name, "phone": item.get(phone_key), "area": item.get("area_name"), "city": item.get("city"), "entries": 0, "last_submitted_at": item.get("submitted_at") or item.get("created_at")})
        bucket["entries"] += 1
        if not bucket.get("phone"):
            bucket["phone"] = item.get(phone_key)
        if item.get("submitted_at") and (not bucket.get("last_submitted_at") or item["submitted_at"] > bucket["last_submitted_at"]):
            bucket["last_submitted_at"] = item["submitted_at"]
    rows = _sort_rows(_filter_rows(list(counts.values()), filters.get("search")), "entries", reverse=True)
    columns = [
        ReportColumn(key="name", label=entity.replace("_", " ").title()),
        ReportColumn(key="phone", label="Phone"),
        ReportColumn(key="area", label="Area"),
        ReportColumn(key="city", label="City"),
        ReportColumn(key="entries", label="Survey Entries"),
        ReportColumn(key="last_submitted_at", label="Last Submitted At"),
    ]
    summary = [_summary_card("Covered", len(rows)), _summary_card("Total Entries", sum(row["entries"] for row in rows))]
    return columns, rows, summary


async def _field_completion_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    entries = await _serialized_entries(db, user, filters)
    rows = []
    for item in entries:
        total = int(item.get("total_fields_count") or 0)
        captured = int(item.get("captured_fields_count") or 0)
        rows.append({
            "reference": item.get("display_reference"),
            "product": item.get("product_name"),
            "retailer": item.get("retailer_name"),
            "doctor": item.get("doctor_name"),
            "status": item.get("status"),
            "captured_fields": captured,
            "total_fields": total,
            "completion_pct": round((captured / total) * 100, 1) if total else 0,
        })
    rows = _sort_rows(rows, "completion_pct", reverse=True)
    columns = [
        ReportColumn(key="reference", label="Reference"), ReportColumn(key="product", label="Product"),
        ReportColumn(key="retailer", label="Retailer"), ReportColumn(key="doctor", label="Doctor"),
        ReportColumn(key="status", label="Status"), ReportColumn(key="captured_fields", label="Captured Fields"),
        ReportColumn(key="total_fields", label="Total Fields"), ReportColumn(key="completion_pct", label="Completion %"),
    ]
    avg_completion = round(sum(row["completion_pct"] for row in rows) / len(rows), 1) if rows else 0
    return columns, rows, [_summary_card("Entries", len(rows)), _summary_card("Average Completion %", avg_completion)]


async def _doctor_master_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    doctors = await _doctors(db, user, filters.get("territory_id"))
    specialities = {str(item.id): item.name for item in (await db.scalars(select(Speciality).where(Speciality.company_id == user.company_id, Speciality.is_deleted.is_(False)))).all()}
    degrees = {str(item.id): item.name for item in (await db.scalars(select(Degree).where(Degree.company_id == user.company_id, Degree.is_deleted.is_(False)))).all()}
    hospitals = {str(item.id): item.name for item in await _hospitals(db, user)}
    territories = {str(item.id): item.area or item.name for item in await _territories(db, user)}
    rows = [{
        "doctor_code": item.doctor_code,
        "name": item.name,
        "speciality": specialities.get(str(item.speciality_id)) if item.speciality_id else None,
        "degree": degrees.get(str(item.degree_id)) if item.degree_id else None,
        "hospital": hospitals.get(str(item.hospital_id)) if item.hospital_id else item.clinic,
        "territory": territories.get(str(item.territory_id)) if item.territory_id else None,
        "phone": item.phone,
        "email": item.email,
        "status": "Active" if item.is_active else "Inactive",
    } for item in doctors]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="doctor_code", label="Doctor Code"), ReportColumn(key="name", label="Doctor"),
        ReportColumn(key="speciality", label="Speciality"), ReportColumn(key="degree", label="Degree"),
        ReportColumn(key="hospital", label="Hospital / Clinic"), ReportColumn(key="territory", label="Area / Territory"),
        ReportColumn(key="phone", label="Phone"), ReportColumn(key="email", label="Email"),
        ReportColumn(key="status", label="Status"),
    ]
    summary = [_summary_card("Doctors", len(rows)), _summary_card("With Phone", sum(1 for row in rows if row.get("phone"))), _summary_card("With Email", sum(1 for row in rows if row.get("email")))]
    return columns, rows, summary


async def _doctor_distribution_report(db: AsyncSession, user: User, filters: dict[str, Any], field: str, label: str):
    _, rows, _ = await _doctor_master_report(db, user, filters)
    counts: Counter = Counter((row.get(field) or "Unknown") for row in rows)
    field_key = label.lower().replace(" ", "_").replace("/", "_")
    payload = _sort_rows([{field_key: key, "doctors": value} for key, value in counts.items()], field_key)
    return [ReportColumn(key=field_key, label=label), ReportColumn(key="doctors", label="Doctors")], payload, [_summary_card("Segments", len(payload)), _summary_card("Doctors", sum(counts.values()))]


async def _doctor_contact_completeness(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _doctor_master_report(db, user, filters)
    payload = [{**row, "contact_status": "Complete" if row.get("phone") and row.get("email") else "Needs follow-up"} for row in rows]
    columns = [ReportColumn(key="doctor_code", label="Doctor Code"), ReportColumn(key="name", label="Doctor"), ReportColumn(key="phone", label="Phone"), ReportColumn(key="email", label="Email"), ReportColumn(key="contact_status", label="Contact Status")]
    summary = [_summary_card("Complete Contacts", sum(1 for row in payload if row["contact_status"] == "Complete")), _summary_card("Needs Follow-up", sum(1 for row in payload if row["contact_status"] != "Complete"))]
    return columns, payload, summary


async def _doctor_survey_coverage(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _doctor_master_report(db, user, filters)
    entries = await _serialized_entries(db, user, filters)
    coverage: Counter = Counter(item.get("doctor_code") or item.get("doctor_name") or "Unknown" for item in entries if item.get("doctor_name"))
    payload = [{**row, "survey_entries": int(coverage.get(row["doctor_code"]) or coverage.get(row["name"]) or 0)} for row in rows]
    columns = [ReportColumn(key="doctor_code", label="Doctor Code"), ReportColumn(key="name", label="Doctor"), ReportColumn(key="speciality", label="Speciality"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="survey_entries", label="Survey Entries")]
    summary = [_summary_card("Doctors with Coverage", sum(1 for row in payload if row["survey_entries"])), _summary_card("Survey-linked Doctors", sum(row["survey_entries"] for row in payload))]
    return columns, payload, summary


async def _retailer_master_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    territories = {str(item.id): item.area or item.name for item in await _territories(db, user)}
    rows = [{
        "name": item.name,
        "phone": item.phone,
        "territory": territories.get(str(item.territory_id)) if item.territory_id else None,
        "address": item.address,
        "status": "Active" if item.is_active else "Inactive",
    } for item in await _retailers(db, user, filters.get("territory_id"))]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="name", label="Retailer"), ReportColumn(key="phone", label="Phone"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="address", label="Address"), ReportColumn(key="status", label="Status")]
    return columns, rows, [_summary_card("Retailers", len(rows)), _summary_card("With Phone", sum(1 for row in rows if row.get("phone")))]


async def _retailer_by_territory(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _retailer_master_report(db, user, filters)
    counts: Counter = Counter(row.get("territory") or "Unknown" for row in rows)
    payload = [{"territory": key, "retailers": value} for key, value in counts.items()]
    return [ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="retailers", label="Retailers")], payload, [_summary_card("Territories", len(payload)), _summary_card("Retailers", sum(counts.values()))]


async def _retailer_contact_completeness(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _retailer_master_report(db, user, filters)
    payload = [{**row, "contact_status": "Complete" if row.get("phone") else "Needs phone"} for row in rows]
    columns = [ReportColumn(key="name", label="Retailer"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="phone", label="Phone"), ReportColumn(key="contact_status", label="Contact Status")]
    summary = [_summary_card("Complete Contacts", sum(1 for row in payload if row["contact_status"] == "Complete")), _summary_card("Needs Phone", sum(1 for row in payload if row["contact_status"] != "Complete"))]
    return columns, payload, summary


async def _retailer_survey_coverage(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _retailer_master_report(db, user, filters)
    entries = await _serialized_entries(db, user, filters)
    coverage: Counter = Counter(item.get("retailer_name") or "Unknown" for item in entries if item.get("retailer_name"))
    payload = [{**row, "survey_entries": int(coverage.get(row["name"]) or 0)} for row in rows]
    columns = [ReportColumn(key="name", label="Retailer"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="phone", label="Phone"), ReportColumn(key="survey_entries", label="Survey Entries")]
    summary = [_summary_card("Covered Retailers", sum(1 for row in payload if row["survey_entries"])), _summary_card("Survey-linked Retailers", sum(row["survey_entries"] for row in payload))]
    return columns, payload, summary


async def _hospital_master_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    territories = {str(item.id): item.area or item.name for item in await _territories(db, user)}
    rows = [{
        "name": item.name,
        "territory": territories.get(str(item.territory_id)) if item.territory_id else None,
        "address": item.address,
        "status": "Active" if item.is_active else "Inactive",
    } for item in await _hospitals(db, user, filters.get("territory_id"))]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="name", label="Hospital / Clinic"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="address", label="Address"), ReportColumn(key="status", label="Status")]
    return columns, rows, [_summary_card("Hospitals", len(rows)), _summary_card("With Address", sum(1 for row in rows if row.get("address")))]


async def _hospital_by_territory(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _hospital_master_report(db, user, filters)
    counts: Counter = Counter(row.get("territory") or "Unknown" for row in rows)
    payload = [{"territory": key, "hospitals": value} for key, value in counts.items()]
    return [ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="hospitals", label="Hospitals")], payload, [_summary_card("Territories", len(payload)), _summary_card("Hospitals", sum(counts.values()))]


async def _hospital_contact_completeness(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _hospital_master_report(db, user, filters)
    payload = [{**row, "address_status": "Complete" if row.get("address") else "Needs address"} for row in rows]
    columns = [ReportColumn(key="name", label="Hospital / Clinic"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="address", label="Address"), ReportColumn(key="address_status", label="Address Status")]
    summary = [_summary_card("Complete Addresses", sum(1 for row in payload if row["address_status"] == "Complete")), _summary_card("Needs Address", sum(1 for row in payload if row["address_status"] != "Complete"))]
    return columns, payload, summary


async def _hospital_survey_coverage(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _hospital_master_report(db, user, filters)
    entries = await _serialized_entries(db, user, filters)
    coverage: Counter = Counter(item.get("hospital_name") or "Unknown" for item in entries if item.get("hospital_name"))
    payload = [{**row, "survey_entries": int(coverage.get(row["name"]) or 0)} for row in rows]
    columns = [ReportColumn(key="name", label="Hospital / Clinic"), ReportColumn(key="territory", label="Area / Territory"), ReportColumn(key="survey_entries", label="Survey Entries")]
    summary = [_summary_card("Covered Hospitals", sum(1 for row in payload if row["survey_entries"])), _summary_card("Survey-linked Hospitals", sum(row["survey_entries"] for row in payload))]
    return columns, payload, summary


async def _product_master_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    templates = await _templates(db, user)
    rows = [{
        "name": item.name,
        "sku": item.sku,
        "description": item.description,
        "template_name": templates.get(str(item.id)).name if templates.get(str(item.id)) else None,
        "target_count": templates.get(str(item.id)).target_count if templates.get(str(item.id)) else None,
        "status": "Active" if item.is_active else "Inactive",
    } for item in await _products(db, user)]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="name", label="Product"), ReportColumn(key="sku", label="SKU"), ReportColumn(key="description", label="Description"), ReportColumn(key="template_name", label="Template"), ReportColumn(key="target_count", label="Target Count"), ReportColumn(key="status", label="Status")]
    return columns, rows, [_summary_card("Products", len(rows)), _summary_card("Templates Linked", sum(1 for row in rows if row.get("template_name")))]


async def _product_survey_coverage(db: AsyncSession, user: User, filters: dict[str, Any]):
    entries = await _serialized_entries(db, user, filters)
    buckets: dict[str, dict[str, Any]] = {}
    for item in entries:
        key = item.get("product_name") or "Unknown"
        bucket = buckets.setdefault(key, {"product": key, "entries": 0, "unique_retailers": set(), "unique_doctors": set(), "unique_hospitals": set()})
        bucket["entries"] += 1
        if item.get("retailer_name"):
            bucket["unique_retailers"].add(item["retailer_name"])
        if item.get("doctor_name"):
            bucket["unique_doctors"].add(item["doctor_name"])
        if item.get("hospital_name"):
            bucket["unique_hospitals"].add(item["hospital_name"])
    rows = [{
        "product": row["product"],
        "entries": row["entries"],
        "unique_retailers": len(row["unique_retailers"]),
        "unique_doctors": len(row["unique_doctors"]),
        "unique_hospitals": len(row["unique_hospitals"]),
    } for row in buckets.values()]
    rows = _sort_rows(rows, "entries", reverse=True)
    columns = [ReportColumn(key="product", label="Product"), ReportColumn(key="entries", label="Entries"), ReportColumn(key="unique_retailers", label="Unique Retailers"), ReportColumn(key="unique_doctors", label="Unique Doctors"), ReportColumn(key="unique_hospitals", label="Unique Hospitals")]
    return columns, rows, [_summary_card("Products Covered", len(rows)), _summary_card("Survey Entries", sum(row["entries"] for row in rows))]


async def _product_completion_summary(db: AsyncSession, user: User, filters: dict[str, Any]):
    templates = await _templates(db, user)
    entries = await _serialized_entries(db, user, filters)
    counts: Counter = Counter(item.get("product_name") or "Unknown" for item in entries if item.get("status") == "submitted")
    rows = []
    for item in await _products(db, user):
        template = templates.get(str(item.id))
        submitted = int(counts.get(item.name) or 0)
        target = int(template.target_count) if template else 0
        rows.append({"product": item.name, "target_count": target, "submitted": submitted, "completion_pct": round((submitted / target) * 100, 1) if target else 0})
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="product", label="Product"), ReportColumn(key="target_count", label="Target Count"), ReportColumn(key="submitted", label="Submitted"), ReportColumn(key="completion_pct", label="Completion %")]
    avg = round(sum(row["completion_pct"] for row in rows) / len(rows), 1) if rows else 0
    return columns, rows, [_summary_card("Products", len(rows)), _summary_card("Average Completion %", avg)]


async def _territory_master_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    rows = [{
        "territory": item.name,
        "area": item.area,
        "city": item.city,
        "district": item.district,
        "state": item.state,
        "pincode": item.pincode,
        "region": item.region,
        "zone": item.zone,
        "beat": item.beat,
        "status": "Active" if item.is_active else "Inactive",
    } for item in await _territories(db, user)]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="territory", label="Territory"), ReportColumn(key="area", label="Area"), ReportColumn(key="city", label="City"), ReportColumn(key="district", label="District"), ReportColumn(key="state", label="State"), ReportColumn(key="pincode", label="Pincode"), ReportColumn(key="region", label="Region"), ReportColumn(key="zone", label="Zone"), ReportColumn(key="beat", label="Beat"), ReportColumn(key="status", label="Status")]
    summary = [_summary_card("Territories", len(rows)), _summary_card("States Covered", len({row["state"] for row in rows if row.get("state")}))]
    return columns, rows, summary


async def _territory_entry_group(db: AsyncSession, user: User, filters: dict[str, Any], field: str, label: str):
    entries = await _serialized_entries(db, user, filters)
    counts: Counter = Counter((item.get(field) or "Unknown") for item in entries)
    field_key = label.lower().replace(" ", "_")
    rows = _sort_rows([{field_key: key, "entries": value} for key, value in counts.items()], "entries", reverse=True)
    return [ReportColumn(key=field_key, label=label), ReportColumn(key="entries", label="Entries")], rows, [_summary_card("Segments", len(rows)), _summary_card("Entries", sum(counts.values()))]


async def _territory_coverage_summary(db: AsyncSession, user: User, filters: dict[str, Any]):
    territories = await _territories(db, user)
    territory_names = {str(item.id): item.area or item.name for item in territories}
    entries = await _serialized_entries(db, user, filters)
    retailers = await _retailers(db, user)
    doctors = await _doctors(db, user)
    hospitals = await _hospitals(db, user)
    entry_counts: Counter = Counter(item.get("area_name") or "Unknown" for item in entries)
    retailer_counts: Counter = Counter(territory_names.get(str(item.territory_id), "Unknown") for item in retailers if item.territory_id)
    doctor_counts: Counter = Counter(territory_names.get(str(item.territory_id), "Unknown") for item in doctors if item.territory_id)
    hospital_counts: Counter = Counter(territory_names.get(str(item.territory_id), "Unknown") for item in hospitals if item.territory_id)
    rows = []
    for territory in territories:
        name = territory.area or territory.name
        rows.append({
            "territory": territory.name,
            "area": territory.area,
            "city": territory.city,
            "survey_entries": int(entry_counts.get(name) or 0),
            "retailers": int(retailer_counts.get(name) or 0),
            "doctors": int(doctor_counts.get(name) or 0),
            "hospitals": int(hospital_counts.get(name) or 0),
        })
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="territory", label="Territory"), ReportColumn(key="area", label="Area"), ReportColumn(key="city", label="City"), ReportColumn(key="survey_entries", label="Survey Entries"), ReportColumn(key="retailers", label="Retailers"), ReportColumn(key="doctors", label="Doctors"), ReportColumn(key="hospitals", label="Hospitals")]
    summary = [_summary_card("Territories", len(rows)), _summary_card("Survey Entries", sum(row["survey_entries"] for row in rows))]
    return columns, rows, summary


async def _user_activity_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    users = await _users(db, user, filters.get("territory_id"))
    entries = await _serialized_entries(db, user, filters)
    submitted: Counter = Counter(item.get("submitted_by_name") or "Unknown" for item in entries)
    draft: Counter = Counter(item.get("submitted_by_name") or "Unknown" for item in entries if item.get("status") == "draft")
    archived: Counter = Counter(item.get("submitted_by_name") or "Unknown" for item in entries if item.get("status") == "archived")
    territories = {str(item.id): item.area or item.name for item in await _territories(db, user)}
    rows = [{
        "user": item.name,
        "email": item.email,
        "role": item.role.name if item.role else None,
        "territory": territories.get(str(item.territory_id)) if item.territory_id else None,
        "submitted_entries": int(submitted.get(item.name) or 0),
        "draft_entries": int(draft.get(item.name) or 0),
        "archived_entries": int(archived.get(item.name) or 0),
        "status": "Active" if item.is_active else "Inactive",
    } for item in users]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="user", label="User"), ReportColumn(key="email", label="Email"), ReportColumn(key="role", label="Role"), ReportColumn(key="territory", label="Territory"), ReportColumn(key="submitted_entries", label="Submitted Entries"), ReportColumn(key="draft_entries", label="Draft Entries"), ReportColumn(key="archived_entries", label="Archived Entries"), ReportColumn(key="status", label="Status")]
    summary = [_summary_card("Users", len(rows)), _summary_card("Submitted Entries", sum(row["submitted_entries"] for row in rows))]
    return columns, rows, summary


async def _user_wise_survey_count(db: AsyncSession, user: User, filters: dict[str, Any]):
    columns, rows, summary = await _user_activity_report(db, user, filters)
    del columns
    payload = [{"user": row["user"], "role": row["role"], "territory": row["territory"], "submitted_entries": row["submitted_entries"], "draft_entries": row["draft_entries"], "archived_entries": row["archived_entries"]} for row in rows]
    new_columns = [ReportColumn(key="user", label="User"), ReportColumn(key="role", label="Role"), ReportColumn(key="territory", label="Territory"), ReportColumn(key="submitted_entries", label="Submitted"), ReportColumn(key="draft_entries", label="Draft"), ReportColumn(key="archived_entries", label="Archived")]
    return new_columns, payload, summary


async def _user_productivity_time_group(db: AsyncSession, user: User, filters: dict[str, Any], kind: str):
    entries = await _serialized_entries(db, user, filters)
    counts: dict[tuple[str, str], int] = defaultdict(int)
    for item in entries:
        label = _local_label(item.get("submitted_at") or item.get("created_at"), kind="month" if kind == "month" else "day")
        counts[(item.get("submitted_by_name") or "Unknown", label)] += 1
    rows = _sort_rows([{"user": user_name, "period": period, "entries": count} for (user_name, period), count in counts.items()], "period")
    return [ReportColumn(key="user", label="User"), ReportColumn(key="period", label="Period"), ReportColumn(key="entries", label="Entries")], rows, [_summary_card("Rows", len(rows)), _summary_card("Entries", sum(row["entries"] for row in rows))]


async def _role_wise_user_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    roles = await _roles(db, user)
    users = await _users(db, user)
    counts: dict[str, dict[str, int]] = defaultdict(lambda: {"users": 0, "active_users": 0})
    for item in users:
        role_name = item.role.name if item.role else "Unknown"
        counts[role_name]["users"] += 1
        if item.is_active:
            counts[role_name]["active_users"] += 1
    rows = [{"role": role.name, "users": counts[role.name]["users"], "active_users": counts[role.name]["active_users"], "permissions": len(role.permissions)} for role in roles]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="role", label="Role"), ReportColumn(key="users", label="Users"), ReportColumn(key="active_users", label="Active Users"), ReportColumn(key="permissions", label="Permissions")]
    summary = [_summary_card("Roles", len(rows)), _summary_card("Users", sum(row["users"] for row in rows))]
    return columns, rows, summary


async def _permission_assignment_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    roles = await _roles(db, user)
    rows = [{"role": role.name, "role_code": role.code, "permission_count": len(role.permissions), "permission_codes": ", ".join(sorted(permission.code for permission in role.permissions))} for role in roles]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [ReportColumn(key="role", label="Role"), ReportColumn(key="role_code", label="Role Code"), ReportColumn(key="permission_count", label="Permission Count"), ReportColumn(key="permission_codes", label="Permissions")]
    summary = [_summary_card("Roles", len(rows)), _summary_card("Assigned Permissions", sum(row["permission_count"] for row in rows))]
    return columns, rows, summary


async def _top_retailers_by_sales(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(Order).options(selectinload(Order.items)).where(Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED.value)
    if user.role.code == "field_staff":
        stmt = stmt.where(Order.mr_user_id == user.id)
    if filters.get("territory_id"):
        stmt = stmt.where(Order.territory_id == filters["territory_id"])
    if filters.get("date_from"):
        stmt = stmt.where(Order.order_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(Order.order_date <= filters["date_to"])
    orders = list((await db.scalars(stmt)).all())

    retailers = {retailer.id: retailer for retailer in await _retailers(db, user)}
    territories = {territory.id: territory for territory in await _territories(db, user)}
    buckets: dict[Any, dict[str, Any]] = {}
    for order in orders:
        retailer = retailers.get(order.retailer_id)
        territory = territories.get(order.territory_id)
        bucket = buckets.setdefault(order.retailer_id, {
            "retailer": retailer.name if retailer else "Unknown",
            "territory": (territory.area or territory.name) if territory else None,
            "orders_count": 0,
            "total_quantity": Decimal("0"),
            "total_sales_amount": Decimal("0"),
        })
        bucket["orders_count"] += 1
        bucket["total_quantity"] += sum((item.quantity for item in order.items), Decimal("0"))
        bucket["total_sales_amount"] += order.total_amount or Decimal("0")

    rows = [
        {
            "retailer": bucket["retailer"],
            "territory": bucket["territory"],
            "orders_count": bucket["orders_count"],
            "total_quantity": float(bucket["total_quantity"]),
            "total_sales_amount": float(bucket["total_sales_amount"]),
        }
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "total_sales_amount", reverse=True)
    columns = [
        ReportColumn(key="retailer", label="Retailer"), ReportColumn(key="territory", label="Territory"),
        ReportColumn(key="orders_count", label="Orders"), ReportColumn(key="total_quantity", label="Total Quantity"),
        ReportColumn(key="total_sales_amount", label="Total Sales Amount"),
    ]
    summary = [
        _summary_card("Retailers", len(rows)),
        _summary_card("Total Orders", sum(row["orders_count"] for row in rows)),
        _summary_card("Total Sales Amount", round(sum(row["total_sales_amount"] for row in rows), 2)),
    ]
    return columns, rows, summary


async def _top_doctors_by_prescriptions(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(RetailerVisit).where(RetailerVisit.company_id == user.company_id, RetailerVisit.status == VisitStatus.SUBMITTED.value)
    if user.role.code == "field_staff":
        stmt = stmt.where(RetailerVisit.mr_user_id == user.id)
    if filters.get("territory_id"):
        stmt = stmt.where(RetailerVisit.territory_id == filters["territory_id"])
    if filters.get("date_from"):
        stmt = stmt.where(RetailerVisit.visit_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(RetailerVisit.visit_date <= filters["date_to"])
    visits = list((await db.scalars(stmt)).all())

    doctors = {doctor.id: doctor for doctor in await _doctors(db, user)}
    territories = {territory.id: territory for territory in await _territories(db, user)}
    product_filter = filters.get("product_id")
    buckets: dict[Any, dict[str, Any]] = {}
    for visit in visits:
        territory = territories.get(visit.territory_id)
        for prescription in visit.prescriptions:
            if product_filter and prescription.product_id != product_filter:
                continue
            doctor = doctors.get(prescription.doctor_id)
            bucket = buckets.setdefault(prescription.doctor_id, {
                "doctor": doctor.name if doctor else "Unknown",
                "territory": (territory.area or territory.name) if territory else None,
                "prescription_events": 0,
                "total_estimated_prescriptions": 0,
                "products": set(),
            })
            bucket["prescription_events"] += 1
            bucket["total_estimated_prescriptions"] += prescription.estimated_prescription_count or 0
            if prescription.product_id:
                bucket["products"].add(prescription.product_id)

    rows = [
        {
            "doctor": bucket["doctor"],
            "territory": bucket["territory"],
            "prescription_events": bucket["prescription_events"],
            "total_estimated_prescriptions": bucket["total_estimated_prescriptions"],
            "products_covered": len(bucket["products"]),
        }
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "total_estimated_prescriptions", reverse=True)
    columns = [
        ReportColumn(key="doctor", label="Doctor"), ReportColumn(key="territory", label="Territory"),
        ReportColumn(key="prescription_events", label="Prescription Events"),
        ReportColumn(key="total_estimated_prescriptions", label="Total Estimated Prescriptions"),
        ReportColumn(key="products_covered", label="Products Covered"),
    ]
    summary = [
        _summary_card("Doctors Covered", len(rows)),
        _summary_card("Total Estimated Prescriptions", sum(row["total_estimated_prescriptions"] for row in rows)),
    ]
    return columns, rows, summary


async def _top_employees_by_sales(db: AsyncSession, user: User, filters: dict[str, Any]):
    order_stmt = select(Order).where(Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED.value)
    visit_stmt = select(RetailerVisit).where(RetailerVisit.company_id == user.company_id, RetailerVisit.status == VisitStatus.SUBMITTED.value)
    if user.role.code == "field_staff":
        order_stmt = order_stmt.where(Order.mr_user_id == user.id)
        visit_stmt = visit_stmt.where(RetailerVisit.mr_user_id == user.id)
    if filters.get("territory_id"):
        order_stmt = order_stmt.where(Order.territory_id == filters["territory_id"])
        visit_stmt = visit_stmt.where(RetailerVisit.territory_id == filters["territory_id"])
    if filters.get("user_id"):
        order_stmt = order_stmt.where(Order.mr_user_id == filters["user_id"])
        visit_stmt = visit_stmt.where(RetailerVisit.mr_user_id == filters["user_id"])
    if filters.get("date_from"):
        order_stmt = order_stmt.where(Order.order_date >= filters["date_from"])
        visit_stmt = visit_stmt.where(RetailerVisit.visit_date >= filters["date_from"])
    if filters.get("date_to"):
        order_stmt = order_stmt.where(Order.order_date <= filters["date_to"])
        visit_stmt = visit_stmt.where(RetailerVisit.visit_date <= filters["date_to"])

    orders = list((await db.scalars(order_stmt)).all())
    visit_counts: Counter = Counter(visit.mr_user_id for visit in (await db.scalars(visit_stmt)).all())

    users_by_id = {item.id: item for item in await _users(db, user, filters.get("territory_id"))}
    territories = {territory.id: territory for territory in await _territories(db, user)}
    buckets: dict[Any, dict[str, Any]] = {}
    for order in orders:
        mr = users_by_id.get(order.mr_user_id)
        territory = territories.get(order.territory_id)
        bucket = buckets.setdefault(order.mr_user_id, {
            "mr_name": mr.name if mr else "Unknown",
            "role": mr.role.name if mr and mr.role else None,
            "territory": (territory.area or territory.name) if territory else None,
            "orders_count": 0,
            "total_sales_amount": Decimal("0"),
        })
        bucket["orders_count"] += 1
        bucket["total_sales_amount"] += order.total_amount or Decimal("0")

    rows = [
        {
            "mr_name": bucket["mr_name"],
            "role": bucket["role"],
            "territory": bucket["territory"],
            "orders_count": bucket["orders_count"],
            "total_sales_amount": float(bucket["total_sales_amount"]),
            "visits_submitted": visit_counts.get(mr_id, 0),
        }
        for mr_id, bucket in buckets.items()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "total_sales_amount", reverse=True)
    columns = [
        ReportColumn(key="mr_name", label="MR"), ReportColumn(key="role", label="Role"), ReportColumn(key="territory", label="Territory"),
        ReportColumn(key="orders_count", label="Orders"), ReportColumn(key="total_sales_amount", label="Total Sales Amount"),
        ReportColumn(key="visits_submitted", label="Visits Submitted"),
    ]
    summary = [
        _summary_card("MRs", len(rows)),
        _summary_card("Total Sales Amount", round(sum(row["total_sales_amount"] for row in rows), 2)),
    ]
    return columns, rows, summary


async def _attendance_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(Attendance).where(Attendance.company_id == user.company_id)
    if user.role.code == "field_staff":
        stmt = stmt.where(Attendance.user_id == user.id)
    if filters.get("user_id"):
        stmt = stmt.where(Attendance.user_id == filters["user_id"])
    if filters.get("status"):
        stmt = stmt.where(Attendance.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(Attendance.attendance_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(Attendance.attendance_date <= filters["date_to"])
    records = list((await db.scalars(stmt.order_by(Attendance.attendance_date.desc()))).all())

    scoped_users = await _users(db, user, filters.get("territory_id"))
    users_by_id = {item.id: item for item in scoped_users}
    if filters.get("territory_id"):
        records = [record for record in records if record.user_id in users_by_id]

    rows = [
        {
            "employee": users_by_id[record.user_id].name if record.user_id in users_by_id else "Unknown",
            "attendance_date": record.attendance_date.isoformat(),
            "status": record.status,
            "punch_in_at": record.punch_in_at.isoformat() if record.punch_in_at else None,
            "punch_out_at": record.punch_out_at.isoformat() if record.punch_out_at else None,
            "total_hours": float(record.total_hours) if record.total_hours is not None else None,
            "is_late": record.is_late,
        }
        for record in records
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="employee", label="Employee"), ReportColumn(key="attendance_date", label="Date"),
        ReportColumn(key="status", label="Status"), ReportColumn(key="punch_in_at", label="Punch In"),
        ReportColumn(key="punch_out_at", label="Punch Out"), ReportColumn(key="total_hours", label="Total Hours"),
        ReportColumn(key="is_late", label="Late"),
    ]
    summary = [
        _summary_card("Present", sum(1 for row in rows if row["status"] == "present")),
        _summary_card("Half Day", sum(1 for row in rows if row["status"] == "half_day")),
        _summary_card("On Leave", sum(1 for row in rows if row["status"] == "on_leave")),
        _summary_card("Marked Absent", sum(1 for row in rows if row["status"] == "absent")),
        _summary_card("Late Arrivals", sum(1 for row in rows if row["is_late"])),
        _summary_card("Scoped Employees", len(scoped_users), helper="Roster size for context -- rows only exist for users who have punched in or been marked"),
    ]
    return columns, rows, summary


async def _orders_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(Order).where(Order.company_id == user.company_id)
    if user.role.code == "field_staff":
        stmt = stmt.where(Order.mr_user_id == user.id)
    if filters.get("territory_id"):
        stmt = stmt.where(Order.territory_id == filters["territory_id"])
    if filters.get("user_id"):
        stmt = stmt.where(Order.mr_user_id == filters["user_id"])
    if filters.get("status"):
        stmt = stmt.where(Order.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(Order.order_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(Order.order_date <= filters["date_to"])
    orders = list((await db.scalars(stmt.order_by(Order.order_date.desc()))).all())

    retailers = {retailer.id: retailer for retailer in await _retailers(db, user)}
    users_by_id = {item.id: item for item in await _users(db, user)}
    territories = {territory.id: territory for territory in await _territories(db, user)}
    rows = [
        {
            "order_reference": order.order_reference,
            "retailer": retailers[order.retailer_id].name if order.retailer_id in retailers else "Unknown",
            "mr": users_by_id[order.mr_user_id].name if order.mr_user_id in users_by_id else "Unknown",
            "territory": ((territories[order.territory_id].area or territories[order.territory_id].name) if order.territory_id in territories else None),
            "order_date": order.order_date.isoformat(),
            "status": order.status,
            "total_amount": float(order.total_amount) if order.total_amount is not None else None,
            "updated_at": order.updated_at.isoformat(),
        }
        for order in orders
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="order_reference", label="Order Reference"), ReportColumn(key="retailer", label="Retailer"),
        ReportColumn(key="mr", label="MR"), ReportColumn(key="territory", label="Territory"),
        ReportColumn(key="order_date", label="Order Date"), ReportColumn(key="status", label="Status"),
        ReportColumn(key="total_amount", label="Total Amount"), ReportColumn(key="updated_at", label="Updated At"),
    ]
    summary = [
        _summary_card("Total Orders", len(rows)),
        _summary_card("Total Value", round(sum(row["total_amount"] or 0 for row in rows), 2)),
        _summary_card("Pending", sum(1 for row in rows if row["status"] == "pending")),
        _summary_card("Delivered", sum(1 for row in rows if row["status"] == "delivered")),
    ]
    return columns, rows, summary


HANDLERS: dict[str, Callable[[AsyncSession, User, dict[str, Any]], Any]] = {
    "survey_entry_summary": _survey_entry_summary,
    "daily_survey_report": lambda db, user, filters: _grouped_entry_report(db, user, filters, "day", "Date"),
    "monthly_survey_report": lambda db, user, filters: _grouped_entry_report(db, user, filters, "month", "Month"),
    "product_wise_survey_report": lambda db, user, filters: _grouped_entry_report(db, user, filters, "product_name", "Product"),
    "status_wise_survey_report": lambda db, user, filters: _grouped_entry_report(db, user, filters, "status", "Status"),
    "user_wise_survey_report": lambda db, user, filters: _grouped_entry_report(db, user, filters, "submitted_by_name", "Submitted By"),
    "territory_wise_survey_report": lambda db, user, filters: _grouped_entry_report(db, user, filters, "area_name", "Area"),
    "retailer_coverage_report": lambda db, user, filters: _coverage_report(db, user, filters, "retailer"),
    "doctor_coverage_report": lambda db, user, filters: _coverage_report(db, user, filters, "doctor"),
    "hospital_coverage_report": lambda db, user, filters: _coverage_report(db, user, filters, "hospital"),
    "survey_field_completion_report": _field_completion_report,
    "doctor_master_report": _doctor_master_report,
    "doctor_by_speciality": lambda db, user, filters: _doctor_distribution_report(db, user, filters, "speciality", "Speciality"),
    "doctor_by_degree": lambda db, user, filters: _doctor_distribution_report(db, user, filters, "degree", "Degree"),
    "doctor_by_hospital": lambda db, user, filters: _doctor_distribution_report(db, user, filters, "hospital", "Hospital / Clinic"),
    "doctor_by_territory": lambda db, user, filters: _doctor_distribution_report(db, user, filters, "territory", "Area / Territory"),
    "doctor_contact_completeness": _doctor_contact_completeness,
    "doctor_survey_coverage": _doctor_survey_coverage,
    "retailer_master_report": _retailer_master_report,
    "retailer_by_territory": _retailer_by_territory,
    "retailer_contact_completeness": _retailer_contact_completeness,
    "retailer_survey_coverage": _retailer_survey_coverage,
    "hospital_master_report": _hospital_master_report,
    "hospital_by_territory": _hospital_by_territory,
    "hospital_contact_completeness": _hospital_contact_completeness,
    "hospital_survey_coverage": _hospital_survey_coverage,
    "product_master_report": _product_master_report,
    "product_survey_coverage": _product_survey_coverage,
    "product_completion_summary": _product_completion_summary,
    "territory_master_report": _territory_master_report,
    "area_wise_survey_report": lambda db, user, filters: _territory_entry_group(db, user, filters, "area_name", "Area"),
    "city_wise_survey_report": lambda db, user, filters: _territory_entry_group(db, user, filters, "city", "City"),
    "district_wise_survey_report": lambda db, user, filters: _territory_entry_group(db, user, filters, "city", "District"),
    "state_wise_survey_report": lambda db, user, filters: _territory_entry_group(db, user, filters, "city", "State"),
    "territory_coverage_summary": _territory_coverage_summary,
    "user_activity_report": _user_activity_report,
    "user_wise_survey_count": _user_wise_survey_count,
    "daily_user_productivity": lambda db, user, filters: _user_productivity_time_group(db, user, filters, "day"),
    "monthly_user_productivity": lambda db, user, filters: _user_productivity_time_group(db, user, filters, "month"),
    "role_wise_user_report": _role_wise_user_report,
    "permission_assignment_report": _permission_assignment_report,
    "top_retailers_by_sales": _top_retailers_by_sales,
    "top_doctors_by_prescriptions": _top_doctors_by_prescriptions,
    "top_employees_by_sales": _top_employees_by_sales,
    "attendance_report": _attendance_report,
    "orders_report": _orders_report,
}


def list_catalog() -> list[ReportCatalogItem]:
    return [
        ReportCatalogItem(
            key=item.key,
            title=item.title,
            description=item.description,
            category=item.category,
            required_permission=REPORT_PERMISSION,
            available_filters=item.available_filters,
            supported_exports=item.supported_exports,
        )
        for item in REPORT_DEFINITIONS
    ]


async def run_report(db: AsyncSession, user: User, report_key: str, filters: dict[str, Any], page: int, size: int) -> ReportResult:
    definition = _definition_or_404(report_key)
    handler = HANDLERS[definition.handler]
    columns, rows, summary_cards = await handler(db, user, filters)
    page_rows, total = _page(rows, page, size)
    await audit(db, user.company_id, user.id, "report", None, "view", after={"report_key": report_key, "filters": {k: str(v) for k, v in filters.items() if v not in (None, "")}})
    await db.commit()
    return ReportResult(
        key=definition.key,
        title=definition.title,
        description=definition.description,
        category=definition.category,
        columns=columns,
        rows=page_rows,
        total=total,
        page=page,
        size=size,
        available_filters=definition.available_filters,
        supported_exports=definition.supported_exports,
        summary_cards=summary_cards,
    )
