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
from app.models.beat import Beat
from app.models.campaign import Campaign
from app.models.commercial import MrTarget, PartyMonthlyBill
from app.models.doctor_operations import DoctorBrf, DoctorCamp
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.leave import LeaveRequest
from app.models.master import Competitor, Degree, Doctor, Hospital, Product, Retailer, Speciality, Territory
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product_price import ProductPrice
from app.models.retailer_visit import (
    RetailerVisit,
    RetailerVisitCompetitor,
    RetailerVisitDoctorReference,
    RetailerVisitPrescription,
    RetailerVisitProduct,
    VisitStatus,
)
from app.models.survey import SurveyEntry, SurveyTemplate
from app.models.ta_expense import TaExpense
from app.models.user import Role, User
from app.schemas.report import ReportCatalogItem, ReportColumn, ReportResult, ReportSummaryCard
from app.services.audit_service import audit
from app.services.organization_service import visible_user_ids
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
    ReportDefinition("user_activity_report", "User Activity Report", "Team user directory enriched with survey activity.", "Employee Reports", ["user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "user_activity_report"),
    ReportDefinition("user_wise_survey_count", "User-wise Survey Count", "Submission counts grouped by user.", "Employee Reports", ["date_from", "date_to", "user_id", "territory_id", "search"], ["csv", "xlsx", "pdf"], "user_wise_survey_count"),
    ReportDefinition("daily_user_productivity", "Daily User Productivity", "Day-wise productivity by field staff and managers.", "Employee Reports", ["date_from", "date_to", "user_id", "territory_id"], ["csv", "xlsx", "pdf"], "daily_user_productivity"),
    ReportDefinition("monthly_user_productivity", "Monthly User Productivity", "Month-wise productivity trend by user.", "Employee Reports", ["date_from", "date_to", "user_id", "territory_id"], ["csv", "xlsx", "pdf"], "monthly_user_productivity"),
    ReportDefinition("role_wise_user_report", "Role-wise User Report", "Role-level user and activation distribution.", "Employee Reports", ["search"], ["csv", "xlsx", "pdf"], "role_wise_user_report"),
    ReportDefinition("permission_assignment_report", "Permission Assignment Report", "Role-wise permission assignments from the live RBAC matrix.", "Employee Reports", ["search"], ["csv", "xlsx", "pdf"], "permission_assignment_report"),
    ReportDefinition("top_retailers_by_sales", "Top Retailers by Sales", "Retailers ranked by total order value from collected orders.", "Retailer Visit Reports", ["territory_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "top_retailers_by_sales"),
    ReportDefinition("top_doctors_by_prescriptions", "Top Doctors by Prescriptions", "Doctors ranked by estimated prescription volume from submitted visits.", "Doctor Reports", ["territory_id", "product_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "top_doctors_by_prescriptions"),
    ReportDefinition("top_employees_by_sales", "Top Employees (MRs) by Sales", "Field staff ranked by total order value collected.", "Employee Reports", ["territory_id", "user_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "top_employees_by_sales"),
    ReportDefinition("attendance_report", "Attendance Report", "Daily attendance records with punch times and status.", "Attendance Reports", ["user_id", "territory_id", "status", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "attendance_report"),
    ReportDefinition("orders_report", "Orders Report", "Every order collected from field visits and its current status.", "Order Reports", ["territory_id", "user_id", "status", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "orders_report"),
    # -- Retailer Visit Reports (real RetailerVisit SQL, not Survey-derived) --
    ReportDefinition("visit_summary_report", "Visit Summary", "Full Retailer Visit detail: reference, MR, retailer, territory, beat, check-in/out, distance, status, order.", "Retailer Visit Reports", ["date_from", "date_to", "territory_id", "user_id", "status", "search"], ["csv", "xlsx", "pdf"], "visit_summary_report"),
    ReportDefinition("daily_visit_report", "Daily Visit Report", "Visit volume grouped by date.", "Retailer Visit Reports", ["date_from", "date_to", "territory_id", "user_id", "status"], ["csv", "xlsx", "pdf"], "daily_visit_report"),
    ReportDefinition("mr_wise_visit_report", "MR-wise Visit Report", "Visit volume grouped by Medical Representative.", "Retailer Visit Reports", ["date_from", "date_to", "territory_id", "user_id", "status"], ["csv", "xlsx", "pdf"], "mr_wise_visit_report"),
    ReportDefinition("territory_wise_visit_report", "Territory-wise Visit Report", "Visit volume grouped by Territory.", "Retailer Visit Reports", ["date_from", "date_to", "territory_id", "status"], ["csv", "xlsx", "pdf"], "territory_wise_visit_report"),
    ReportDefinition("beat_wise_visit_report", "Beat-wise Visit Report", "Visit volume grouped by Beat.", "Retailer Visit Reports", ["date_from", "date_to", "territory_id", "status"], ["csv", "xlsx", "pdf"], "beat_wise_visit_report"),
    ReportDefinition("visit_status_report", "Visit Status Report", "Visit funnel across draft, checked-in, submitted and cancelled.", "Retailer Visit Reports", ["date_from", "date_to", "territory_id", "user_id"], ["csv", "xlsx", "pdf"], "visit_status_report"),
    ReportDefinition("gps_compliance_report", "GPS Compliance / Override Report", "Check-in distance and manual GPS override reasons per visit.", "GPS Reports", ["date_from", "date_to", "territory_id", "user_id", "status", "search"], ["csv", "xlsx", "pdf"], "gps_compliance_report"),
    # -- Product Observation Reports (from RetailerVisitProduct / OrderItem, not master-only) --
    ReportDefinition("product_wise_stock_report", "Product-wise Stock", "Stock availability and average stock quantity observed during visits.", "Product Reports", ["date_from", "date_to", "territory_id", "user_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "product_wise_stock_report"),
    ReportDefinition("product_wise_monthly_sales_report", "Product-wise Monthly Sales", "Order quantity and value by product, grouped by month.", "Product Reports", ["date_from", "date_to", "territory_id", "user_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "product_wise_monthly_sales_report"),
    ReportDefinition("product_wise_orders_report", "Product-wise Orders", "Order quantity and value by product.", "Product Reports", ["date_from", "date_to", "territory_id", "user_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "product_wise_orders_report"),
    # -- Competitor Reports (from RetailerVisitCompetitor -- this category had zero reports before) --
    ReportDefinition("competitor_observation_summary", "Competitor Observation Summary", "Competitor brand observations with average MRP/PTR from field visits.", "Competitor Reports", ["date_from", "date_to", "territory_id", "user_id", "search"], ["csv", "xlsx", "pdf"], "competitor_observation_summary"),
    ReportDefinition("competitor_price_comparison", "Competitor Price Comparison", "Row-level competitor MRP/PTR observations mapped to our own products.", "Competitor Reports", ["date_from", "date_to", "territory_id", "user_id", "search"], ["csv", "xlsx", "pdf"], "competitor_price_comparison"),
    # -- Doctor Reference Reports (from RetailerVisitDoctorReference, not Survey-derived) --
    ReportDefinition("doctor_reference_summary", "Doctor Reference Summary", "Doctor references captured during visits, with retailer coverage.", "Doctor Reports", ["date_from", "date_to", "territory_id", "user_id", "search"], ["csv", "xlsx", "pdf"], "doctor_reference_summary"),
    ReportDefinition("doctor_reference_history", "Doctor Reference History", "Row-level doctor reference history: visit, retailer, MR, relationship and feedback.", "Doctor Reports", ["date_from", "date_to", "territory_id", "user_id", "search"], ["csv", "xlsx", "pdf"], "doctor_reference_history"),
    # -- Order Reports (expanded) --
    ReportDefinition("pending_order_report", "Pending Order Report", "Orders awaiting confirmation.", "Order Reports", ["territory_id", "user_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "pending_order_report"),
    ReportDefinition("cancelled_orders_report", "Cancelled Orders", "Orders that were cancelled.", "Order Reports", ["territory_id", "user_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "cancelled_orders_report"),
    ReportDefinition("delivered_orders_report", "Delivered Orders", "Orders that have been delivered.", "Order Reports", ["territory_id", "user_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "delivered_orders_report"),
    ReportDefinition("order_tax_value_report", "Tax and Value Report", "Subtotal, tax and grand total per order.", "Order Reports", ["territory_id", "date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "order_tax_value_report"),
    # -- Attendance Reports (expanded) --
    ReportDefinition("monthly_attendance_report", "Monthly Attendance", "Attendance status counts and total hours grouped by employee and month.", "Attendance Reports", ["user_id", "territory_id", "date_from", "date_to"], ["csv", "xlsx", "pdf"], "monthly_attendance_report"),
    ReportDefinition("missing_punchout_report", "Missing Punch-Out Report", "Past attendance days with a punch-in but no punch-out recorded.", "Attendance Reports", ["user_id", "territory_id", "date_from", "date_to"], ["csv", "xlsx", "pdf"], "missing_punchout_report"),
    ReportDefinition("working_hours_report", "Working Hours Report", "Total and average working hours per employee.", "Attendance Reports", ["user_id", "territory_id", "date_from", "date_to"], ["csv", "xlsx", "pdf"], "working_hours_report"),
    # -- Master Data Reports (new category -- server-side equivalent of System Readiness checks) --
    ReportDefinition("master_data_quality_report", "Master Data Quality Report", "Products without price, retailers without territory/beat/verified GPS, doctors without practice locations, employees without manager/territory.", "Master Data Reports", ["search"], ["csv", "xlsx", "pdf"], "master_data_quality_report"),
    ReportDefinition("ta_expenses_report", "TA / DA & Field Expense Claims Report", "Travel allowance, daily allowance, distance and approval status by employee.", "HRM & TA Reports", ["date_from", "date_to", "user_id", "status", "search"], ["csv", "xlsx", "pdf"], "ta_expenses_report"),
    ReportDefinition("leave_requests_report", "Leave Requests & Approval Report", "Leave applications, leave types, total days and approval status.", "HRM & TA Reports", ["date_from", "date_to", "user_id", "status", "search"], ["csv", "xlsx", "pdf"], "leave_requests_report"),
    ReportDefinition("attendance_imei_gps_report", "Attendance GPS & Device IMEI Report", "Live punch-in/out times, GPS coordinates, device IMEI and late status.", "HRM & TA Reports", ["date_from", "date_to", "user_id", "status", "search"], ["csv", "xlsx", "pdf"], "attendance_imei_gps_report"),
    ReportDefinition("device_imei_compliance_report", "Device IMEI Lock Compliance Report", "Registered device IMEI and lock enforcement status per employee.", "HRM & TA Reports", ["search"], ["csv", "xlsx", "pdf"], "device_imei_compliance_report"),
    ReportDefinition("party_billing_dues_report", "Party Billing & Dues Report", "Generated party bills, paid amounts, balance dues and payment status.", "Billing & Inventory Reports", ["status", "search"], ["csv", "xlsx", "pdf"], "party_billing_dues_report"),
    ReportDefinition("inventory_stock_report", "Company Inventory & Stock Valuation Report", "Product opening stock, stock in, current available stock and reorder status.", "Billing & Inventory Reports", ["search"], ["csv", "xlsx", "pdf"], "inventory_stock_report"),
    ReportDefinition("mr_targets_achievement_report", "MR Targets vs Achievement Report", "Monthly target quantity, received quantity, achievement % and target amount.", "Billing & Inventory Reports", ["user_id", "product_id", "search"], ["csv", "xlsx", "pdf"], "mr_targets_achievement_report"),
    ReportDefinition("doctor_camps_report", "Doctor Campaign (CAMP) Report", "Medical camp dates, doctors, venues, patients attended, prescriptions and PTS/POB.", "Doctor Operations & Campaigns", ["date_from", "date_to", "search"], ["csv", "xlsx", "pdf"], "doctor_camps_report"),
    ReportDefinition("doctor_brf_report", "Doctor BRF & ROI Report", "Business Request Forms (BRF) with requested amount, expected business and status.", "Doctor Operations & Campaigns", ["status", "search"], ["csv", "xlsx", "pdf"], "doctor_brf_report"),
    ReportDefinition("doctor_chambers_report", "Doctor Multiple Chambers Report", "All doctor chambers/clinics with type, city, coordinates and verification status.", "Doctor Operations & Campaigns", ["search"], ["csv", "xlsx", "pdf"], "doctor_chambers_report"),
    ReportDefinition("advertisements_performance_report", "Advertisement & Campaign Analytics Report", "Campaign placements, status, impressions, clicks, dismissals and CTR %.", "Doctor Operations & Campaigns", ["status", "search"], ["csv", "xlsx", "pdf"], "advertisements_performance_report"),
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
    # `... or ""` previously coerced a legitimate 0 / 0.0 to "" (falsy), which then compared
    # against real numbers from other rows and raised TypeError -- fixed by only substituting a
    # fallback for genuinely missing (None) values, typed to match the column's own values.
    sample = next((row.get(primary) for row in rows if row.get(primary) is not None), None)
    fallback: Any = 0 if isinstance(sample, (int, float)) and not isinstance(sample, bool) else ""
    return sorted(rows, key=lambda row: (row.get(primary) is None, row.get(primary) if row.get(primary) is not None else fallback), reverse=reverse)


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
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(Order.mr_user_id.in_(scope))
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
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(RetailerVisit.mr_user_id.in_(scope))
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
    scope = await visible_user_ids(db, user)
    if scope is not None:
        order_stmt = order_stmt.where(Order.mr_user_id.in_(scope))
        visit_stmt = visit_stmt.where(RetailerVisit.mr_user_id.in_(scope))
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
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(Attendance.user_id.in_(scope))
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
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(Order.mr_user_id.in_(scope))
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
            "order_id": str(order.id),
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
        # order_id is deliberately not a visible column (no raw UUIDs shown) -- it stays in each
        # row dict so the frontend can turn "Order Reference" into a drill-down link.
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


def _order_status_report(status: str):
    async def handler(db: AsyncSession, user: User, filters: dict[str, Any]):
        return await _orders_report(db, user, {**filters, "status": status})

    return handler


async def _beats(db: AsyncSession, user: User, territory_id=None) -> list[Beat]:
    stmt = select(Beat).where(Beat.company_id == user.company_id, Beat.is_deleted.is_(False))
    if territory_id:
        stmt = stmt.where(Beat.territory_id == territory_id)
    return list((await db.scalars(stmt.order_by(Beat.name.asc()))).all())


async def _scoped_visits(db: AsyncSession, user: User, filters: dict[str, Any]) -> list[RetailerVisit]:
    stmt = select(RetailerVisit).where(RetailerVisit.company_id == user.company_id)
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(RetailerVisit.mr_user_id.in_(scope))
    if filters.get("territory_id"):
        stmt = stmt.where(RetailerVisit.territory_id == filters["territory_id"])
    if filters.get("user_id"):
        stmt = stmt.where(RetailerVisit.mr_user_id == filters["user_id"])
    if filters.get("status"):
        stmt = stmt.where(RetailerVisit.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(RetailerVisit.visit_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(RetailerVisit.visit_date <= filters["date_to"])
    return list((await db.scalars(stmt.order_by(RetailerVisit.visit_date.desc()))).all())


def _visit_row(visit: RetailerVisit) -> dict[str, Any]:
    return {
        "visit_id": str(visit.id),
        "visit_reference": visit.visit_reference,
        "visit_date": visit.visit_date.isoformat(),
        "mr": visit.mr_name or "Unknown",
        "retailer": visit.retailer_name or "Unknown",
        "territory": visit.territory_name,
        "beat": visit.beat_name,
        "check_in_at": visit.check_in_at.isoformat() if visit.check_in_at else None,
        "check_out_at": visit.check_out_at.isoformat() if visit.check_out_at else None,
        "distance_meters": float(visit.retailer_distance_meters) if visit.retailer_distance_meters is not None else None,
        "status": visit.status,
        "products_count": len(visit.products),
        "doctors_count": len(visit.doctor_references),
        "order_reference": visit.order_reference,
        "remarks": visit.remarks,
    }


async def _visit_summary_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, filters)
    rows = _filter_rows([_visit_row(visit) for visit in visits], filters.get("search"))
    columns = [
        # visit_id is deliberately not a visible column (no raw UUIDs shown) -- it stays in each
        # row dict so the frontend can turn "Visit Reference" into a drill-down link.
        ReportColumn(key="visit_reference", label="Visit Reference"),
        ReportColumn(key="visit_date", label="Date"), ReportColumn(key="mr", label="MR"), ReportColumn(key="retailer", label="Retailer"),
        ReportColumn(key="territory", label="Territory"), ReportColumn(key="beat", label="Beat"),
        ReportColumn(key="check_in_at", label="Check-In"), ReportColumn(key="check_out_at", label="Check-Out"),
        ReportColumn(key="distance_meters", label="Distance (m)"), ReportColumn(key="status", label="Status"),
        ReportColumn(key="products_count", label="Products"), ReportColumn(key="doctors_count", label="Doctors"),
        ReportColumn(key="order_reference", label="Order Reference"), ReportColumn(key="remarks", label="Remarks"),
    ]
    summary = [
        _summary_card("Total Visits", len(rows)),
        _summary_card("Submitted", sum(1 for row in rows if row["status"] == VisitStatus.SUBMITTED.value)),
        _summary_card("Cancelled", sum(1 for row in rows if row["status"] == VisitStatus.CANCELLED.value)),
        _summary_card("With Order", sum(1 for row in rows if row["order_reference"])),
    ]
    return columns, rows, summary


async def _visit_group_report(db: AsyncSession, user: User, filters: dict[str, Any], group_key: str, label: str):
    visits = await _scoped_visits(db, user, filters)
    rows_all = [_visit_row(visit) for visit in visits]
    buckets: dict[str, dict[str, Any]] = {}
    for row in rows_all:
        key = row.get(group_key) or "Unassigned"
        bucket = buckets.setdefault(key, {label.lower(): key, "visit_count": 0, "submitted_count": 0, "with_order_count": 0})
        bucket["visit_count"] += 1
        if row["status"] == VisitStatus.SUBMITTED.value:
            bucket["submitted_count"] += 1
        if row["order_reference"]:
            bucket["with_order_count"] += 1
    rows = _filter_rows(list(buckets.values()), filters.get("search"))
    rows = _sort_rows(rows, "visit_count", reverse=True)
    field_key = label.lower()
    columns = [
        ReportColumn(key=field_key, label=label), ReportColumn(key="visit_count", label="Visits"),
        ReportColumn(key="submitted_count", label="Submitted"), ReportColumn(key="with_order_count", label="With Order"),
    ]
    summary = [_summary_card(f"{label} Groups", len(rows)), _summary_card("Total Visits", len(rows_all))]
    return columns, rows, summary


async def _visit_status_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    return await _visit_group_report(db, user, filters, "status", "Status")


async def _gps_compliance_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, filters)
    rows = [
        {
            "visit_id": str(visit.id),
            "visit_reference": visit.visit_reference,
            "mr": visit.mr_name,
            "retailer": visit.retailer_name,
            "check_in_at": visit.check_in_at.isoformat() if visit.check_in_at else None,
            "distance_meters": float(visit.retailer_distance_meters) if visit.retailer_distance_meters is not None else None,
            "override_reason": visit.location_exception_reason,
            "status": visit.status,
        }
        for visit in visits
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="visit_reference", label="Visit Reference"), ReportColumn(key="mr", label="MR"),
        ReportColumn(key="retailer", label="Retailer"), ReportColumn(key="check_in_at", label="Check-In"),
        ReportColumn(key="distance_meters", label="Distance (m)"), ReportColumn(key="override_reason", label="Override Reason"),
        ReportColumn(key="status", label="Status"),
    ]
    summary = [
        _summary_card("Total Visits", len(rows)),
        _summary_card("GPS Overrides", sum(1 for row in rows if row["override_reason"])),
        _summary_card("No Check-In Recorded", sum(1 for row in rows if not row["check_in_at"])),
    ]
    return columns, rows, summary


async def _daily_visit_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    return await _visit_group_report(db, user, filters, "visit_date", "Date")


async def _mr_wise_visit_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    return await _visit_group_report(db, user, filters, "mr", "MR")


async def _territory_wise_visit_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    return await _visit_group_report(db, user, filters, "territory", "Territory")


async def _beat_wise_visit_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    return await _visit_group_report(db, user, filters, "beat", "Beat")


async def _product_wise_stock_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, {**filters, "status": filters.get("status") or VisitStatus.SUBMITTED.value})
    products = {product.id: product for product in await _products(db, user)}
    product_filter = filters.get("product_id")
    buckets: dict[Any, dict[str, Any]] = {}
    for visit in visits:
        for item in visit.products:
            if product_filter and item.product_id != product_filter:
                continue
            product = products.get(item.product_id)
            bucket = buckets.setdefault(item.product_id, {
                "product": product.name if product else "Unknown", "observations": 0,
                "total_stock_qty": Decimal("0"), "stock_readings": 0, "out_of_stock_count": 0,
            })
            bucket["observations"] += 1
            if item.current_stock_qty is not None:
                bucket["total_stock_qty"] += item.current_stock_qty
                bucket["stock_readings"] += 1
            if item.stock_available is False:
                bucket["out_of_stock_count"] += 1
    rows = [
        {
            "product": bucket["product"], "observations": bucket["observations"],
            "average_stock_qty": round(float(bucket["total_stock_qty"] / bucket["stock_readings"]), 2) if bucket["stock_readings"] else None,
            "out_of_stock_count": bucket["out_of_stock_count"],
        }
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "observations", reverse=True)
    columns = [
        ReportColumn(key="product", label="Product"), ReportColumn(key="observations", label="Observations"),
        ReportColumn(key="average_stock_qty", label="Average Stock Qty"), ReportColumn(key="out_of_stock_count", label="Out-of-Stock Incidents"),
    ]
    summary = [_summary_card("Products Observed", len(rows)), _summary_card("Total Observations", sum(row["observations"] for row in rows))]
    return columns, rows, summary


async def _order_items_scoped(db: AsyncSession, user: User, filters: dict[str, Any]) -> list[OrderItem]:
    stmt = select(OrderItem).options(selectinload(OrderItem.product)).join(Order, Order.id == OrderItem.order_id).where(
        Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED.value
    )
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(Order.mr_user_id.in_(scope))
    if filters.get("territory_id"):
        stmt = stmt.where(Order.territory_id == filters["territory_id"])
    if filters.get("user_id"):
        stmt = stmt.where(Order.mr_user_id == filters["user_id"])
    if filters.get("product_id"):
        stmt = stmt.where(OrderItem.product_id == filters["product_id"])
    if filters.get("date_from"):
        stmt = stmt.where(Order.order_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(Order.order_date <= filters["date_to"])
    return list((await db.scalars(stmt)).all())


async def _product_wise_orders_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    items = await _order_items_scoped(db, user, filters)
    buckets: dict[Any, dict[str, Any]] = {}
    for item in items:
        bucket = buckets.setdefault(item.product_id, {
            "product": item.product_name or "Unknown", "orders": 0,
            "total_quantity": Decimal("0"), "total_value": Decimal("0"),
        })
        bucket["orders"] += 1
        bucket["total_quantity"] += item.quantity or Decimal("0")
        bucket["total_value"] += item.line_amount or Decimal("0")
    rows = [
        {"product": bucket["product"], "orders": bucket["orders"], "total_quantity": float(bucket["total_quantity"]), "total_value": round(float(bucket["total_value"]), 2)}
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "total_value", reverse=True)
    columns = [
        ReportColumn(key="product", label="Product"), ReportColumn(key="orders", label="Order Lines"),
        ReportColumn(key="total_quantity", label="Total Quantity"), ReportColumn(key="total_value", label="Total Value"),
    ]
    summary = [_summary_card("Products Ordered", len(rows)), _summary_card("Total Value", round(sum(row["total_value"] for row in rows), 2))]
    return columns, rows, summary


async def _product_wise_monthly_sales_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    items = await _order_items_scoped(db, user, filters)
    orders_by_id = {}
    if items:
        order_ids = {item.order_id for item in items}
        orders_by_id = {order.id: order for order in (await db.scalars(select(Order).where(Order.id.in_(order_ids)))).all()}
    buckets: dict[tuple[Any, str], dict[str, Any]] = {}
    for item in items:
        order = orders_by_id.get(item.order_id)
        if not order:
            continue
        month_label = order.order_date.strftime("%b %Y")
        key = (item.product_id, month_label)
        bucket = buckets.setdefault(key, {"product": item.product_name or "Unknown", "month": month_label, "total_quantity": Decimal("0"), "total_value": Decimal("0")})
        bucket["total_quantity"] += item.quantity or Decimal("0")
        bucket["total_value"] += item.line_amount or Decimal("0")
    rows = [
        {"product": bucket["product"], "month": bucket["month"], "total_quantity": float(bucket["total_quantity"]), "total_value": round(float(bucket["total_value"]), 2)}
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="product", label="Product"), ReportColumn(key="month", label="Month"),
        ReportColumn(key="total_quantity", label="Total Quantity"), ReportColumn(key="total_value", label="Total Value"),
    ]
    summary = [_summary_card("Product-Months", len(rows)), _summary_card("Total Value", round(sum(row["total_value"] for row in rows), 2))]
    return columns, rows, summary


async def _competitor_observation_summary(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, {**filters, "status": filters.get("status") or VisitStatus.SUBMITTED.value})
    buckets: dict[str, dict[str, Any]] = {}
    for visit in visits:
        for row in visit.competitors:
            key = row.brand_name or "Unknown Brand"
            bucket = buckets.setdefault(key, {
                "brand": key, "observations": 0, "mrp_total": Decimal("0"), "mrp_count": 0,
                "ptr_total": Decimal("0"), "ptr_count": 0,
            })
            bucket["observations"] += 1
            if row.mrp is not None:
                bucket["mrp_total"] += row.mrp
                bucket["mrp_count"] += 1
            if row.ptr is not None:
                bucket["ptr_total"] += row.ptr
                bucket["ptr_count"] += 1
    rows = [
        {
            "brand": bucket["brand"], "observations": bucket["observations"],
            "average_mrp": round(float(bucket["mrp_total"] / bucket["mrp_count"]), 2) if bucket["mrp_count"] else None,
            "average_ptr": round(float(bucket["ptr_total"] / bucket["ptr_count"]), 2) if bucket["ptr_count"] else None,
        }
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "observations", reverse=True)
    columns = [
        ReportColumn(key="brand", label="Competitor Brand"), ReportColumn(key="observations", label="Observations"),
        ReportColumn(key="average_mrp", label="Average MRP"), ReportColumn(key="average_ptr", label="Average PTR"),
    ]
    summary = [_summary_card("Brands Observed", len(rows)), _summary_card("Total Observations", sum(row["observations"] for row in rows))]
    return columns, rows, summary


async def _competitor_price_comparison(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, {**filters, "status": filters.get("status") or VisitStatus.SUBMITTED.value})
    products = {product.id: product for product in await _products(db, user)}
    rows = []
    for visit in visits:
        for row in visit.competitors:
            our_product = products.get(row.mapped_product_id) if row.mapped_product_id else None
            rows.append({
                "visit_id": str(visit.id),
                "retailer": visit.retailer_name,
                "our_product": our_product.name if our_product else None,
                "competitor_brand": row.brand_name,
                "our_mrp": None,
                "competitor_mrp": float(row.mrp) if row.mrp is not None else None,
                "competitor_ptr": float(row.ptr) if row.ptr is not None else None,
                "visit_date": visit.visit_date.isoformat(),
            })
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="visit_date", label="Date"), ReportColumn(key="retailer", label="Retailer"),
        ReportColumn(key="our_product", label="Our Product"), ReportColumn(key="competitor_brand", label="Competitor Brand"),
        ReportColumn(key="competitor_mrp", label="Competitor MRP"), ReportColumn(key="competitor_ptr", label="Competitor PTR"),
    ]
    summary = [_summary_card("Comparisons Captured", len(rows))]
    return columns, rows, summary


async def _doctor_reference_summary(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, {**filters, "status": filters.get("status") or VisitStatus.SUBMITTED.value})
    doctors = {doctor.id: doctor for doctor in await _doctors(db, user)}
    buckets: dict[Any, dict[str, Any]] = {}
    for visit in visits:
        for ref in visit.doctor_references:
            doctor = doctors.get(ref.doctor_id)
            bucket = buckets.setdefault(ref.doctor_id, {"doctor": doctor.name if doctor else "Unknown", "references": 0, "retailers": set()})
            bucket["references"] += 1
            bucket["retailers"].add(visit.retailer_id)
    rows = [
        {"doctor": bucket["doctor"], "references": bucket["references"], "retailers_covered": len(bucket["retailers"])}
        for bucket in buckets.values()
    ]
    rows = _filter_rows(rows, filters.get("search"))
    rows = _sort_rows(rows, "references", reverse=True)
    columns = [
        ReportColumn(key="doctor", label="Doctor"), ReportColumn(key="references", label="References"),
        ReportColumn(key="retailers_covered", label="Retailers Covered"),
    ]
    summary = [_summary_card("Doctors Referenced", len(rows)), _summary_card("Total References", sum(row["references"] for row in rows))]
    return columns, rows, summary


async def _doctor_reference_history(db: AsyncSession, user: User, filters: dict[str, Any]):
    visits = await _scoped_visits(db, user, {**filters, "status": filters.get("status") or VisitStatus.SUBMITTED.value})
    doctors = {doctor.id: doctor for doctor in await _doctors(db, user)}
    rows = []
    for visit in visits:
        for ref in visit.doctor_references:
            doctor = doctors.get(ref.doctor_id)
            rows.append({
                "visit_id": str(visit.id),
                "visit_date": visit.visit_date.isoformat(),
                "doctor": doctor.name if doctor else "Unknown",
                "retailer": visit.retailer_name,
                "mr": visit.mr_name,
                "relationship_type": ref.relationship_type,
                "retailer_feedback": ref.retailer_feedback,
                "remarks": ref.remarks,
            })
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="visit_date", label="Date"), ReportColumn(key="doctor", label="Doctor"),
        ReportColumn(key="retailer", label="Retailer"), ReportColumn(key="mr", label="MR"),
        ReportColumn(key="relationship_type", label="Relationship"), ReportColumn(key="retailer_feedback", label="Retailer Feedback"),
        ReportColumn(key="remarks", label="Remarks"),
    ]
    summary = [_summary_card("References", len(rows))]
    return columns, rows, summary


async def _order_tax_value_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(Order).where(Order.company_id == user.company_id, Order.status != OrderStatus.CANCELLED.value)
    scope = await visible_user_ids(db, user)
    if scope is not None:
        stmt = stmt.where(Order.mr_user_id.in_(scope))
    if filters.get("territory_id"):
        stmt = stmt.where(Order.territory_id == filters["territory_id"])
    if filters.get("date_from"):
        stmt = stmt.where(Order.order_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(Order.order_date <= filters["date_to"])
    orders = list((await db.scalars(stmt.order_by(Order.order_date.desc()))).all())
    rows = [
        {
            "order_id": str(order.id),
            "order_reference": order.order_reference,
            "retailer": order.retailer_name,
            "subtotal": float(order.subtotal_amount) if order.subtotal_amount is not None else None,
            "tax": float(order.tax_amount) if order.tax_amount is not None else None,
            "grand_total": float(order.grand_total) if order.grand_total is not None else (float(order.total_amount) if order.total_amount is not None else None),
        }
        for order in orders
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="order_reference", label="Order Reference"), ReportColumn(key="retailer", label="Retailer"),
        ReportColumn(key="subtotal", label="Subtotal"), ReportColumn(key="tax", label="Tax"), ReportColumn(key="grand_total", label="Grand Total"),
    ]
    summary = [
        _summary_card("Orders", len(rows)),
        _summary_card("Total Subtotal", round(sum(row["subtotal"] or 0 for row in rows), 2)),
        _summary_card("Total Tax", round(sum(row["tax"] or 0 for row in rows), 2)),
        _summary_card("Total Grand Total", round(sum(row["grand_total"] or 0 for row in rows), 2)),
    ]
    return columns, rows, summary


async def _monthly_attendance_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    columns, rows, _ = await _attendance_report(db, user, filters)
    buckets: dict[tuple[str, str], dict[str, Any]] = {}
    for row in rows:
        month_label = datetime.strptime(row["attendance_date"], "%Y-%m-%d").strftime("%b %Y")
        key = (row["employee"], month_label)
        bucket = buckets.setdefault(key, {"employee": row["employee"], "month": month_label, "present": 0, "absent": 0, "half_day": 0, "on_leave": 0, "total_hours": 0.0})
        if row["status"] in bucket:
            bucket[row["status"]] += 1
        bucket["total_hours"] += row["total_hours"] or 0.0
    out_rows = [dict(bucket, total_hours=round(bucket["total_hours"], 2)) for bucket in buckets.values()]
    out_rows = _sort_rows(out_rows, "month")
    out_columns = [
        ReportColumn(key="employee", label="Employee"), ReportColumn(key="month", label="Month"),
        ReportColumn(key="present", label="Present"), ReportColumn(key="absent", label="Absent"),
        ReportColumn(key="half_day", label="Half Day"), ReportColumn(key="on_leave", label="On Leave"),
        ReportColumn(key="total_hours", label="Total Hours"),
    ]
    summary = [_summary_card("Employee-Months", len(out_rows))]
    return out_columns, out_rows, summary


async def _missing_punchout_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _attendance_report(db, user, filters)
    today_str = datetime.now(DISPLAY_TZ).date().isoformat()
    missing = [row for row in rows if row["punch_in_at"] and not row["punch_out_at"] and row["attendance_date"] < today_str]
    columns = [
        ReportColumn(key="employee", label="Employee"), ReportColumn(key="attendance_date", label="Date"),
        ReportColumn(key="punch_in_at", label="Punch In"), ReportColumn(key="status", label="Status"),
    ]
    summary = [_summary_card("Missing Punch-Outs", len(missing))]
    return columns, missing, summary


async def _working_hours_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    _, rows, _ = await _attendance_report(db, user, filters)
    buckets: dict[str, dict[str, Any]] = {}
    for row in rows:
        bucket = buckets.setdefault(row["employee"], {"employee": row["employee"], "days_recorded": 0, "total_hours": 0.0})
        bucket["days_recorded"] += 1
        bucket["total_hours"] += row["total_hours"] or 0.0
    out_rows = [
        dict(bucket, total_hours=round(bucket["total_hours"], 2), average_hours=round(bucket["total_hours"] / bucket["days_recorded"], 2) if bucket["days_recorded"] else None)
        for bucket in buckets.values()
    ]
    out_rows = _sort_rows(out_rows, "total_hours", reverse=True)
    columns = [
        ReportColumn(key="employee", label="Employee"), ReportColumn(key="days_recorded", label="Days Recorded"),
        ReportColumn(key="total_hours", label="Total Hours"), ReportColumn(key="average_hours", label="Average Hours / Day"),
    ]
    summary = [_summary_card("Employees", len(out_rows))]
    return columns, out_rows, summary


async def _master_data_quality_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    company_id = user.company_id
    rows: list[dict[str, Any]] = []

    products = list((await db.scalars(select(Product).where(Product.company_id == company_id, Product.is_deleted.is_(False)))).all())
    for product in products:
        if product.current_mrp is None and product.current_ptr is None and product.current_pts is None:
            rows.append({"category": "Product Pricing", "entity_type": "Product", "entity_id": str(product.id), "entity_name": product.name, "issue": "No active price (MRP/PTR/PTS)"})

    retailers = list((await db.scalars(select(Retailer).where(Retailer.company_id == company_id, Retailer.is_deleted.is_(False)))).all())
    for retailer in retailers:
        if not retailer.territory_id:
            rows.append({"category": "Retailer Coverage", "entity_type": "Retailer", "entity_id": str(retailer.id), "entity_name": retailer.name, "issue": "No Territory assigned"})
        if not retailer.beat_id:
            rows.append({"category": "Retailer Coverage", "entity_type": "Retailer", "entity_id": str(retailer.id), "entity_name": retailer.name, "issue": "No Beat assigned"})
        if retailer.location_verification_status != "verified":
            rows.append({"category": "Retailer Coverage", "entity_type": "Retailer", "entity_id": str(retailer.id), "entity_name": retailer.name, "issue": "GPS location not verified"})

    doctors = list((await db.scalars(select(Doctor).where(Doctor.company_id == company_id, Doctor.is_deleted.is_(False)))).all())
    doctors_with_locations = set(
        (await db.scalars(select(DoctorPracticeLocation.doctor_id).where(DoctorPracticeLocation.company_id == company_id, DoctorPracticeLocation.is_deleted.is_(False)))).all()
    )
    for doctor in doctors:
        if doctor.id not in doctors_with_locations:
            rows.append({"category": "Doctor Coverage", "entity_type": "Doctor", "entity_id": str(doctor.id), "entity_name": doctor.name, "issue": "No Practice Location recorded"})

    employees = list((await db.scalars(select(User).where(User.company_id == company_id, User.is_deleted.is_(False)))).all())
    for employee in employees:
        if not employee.manager_id:
            rows.append({"category": "Employee Assignment", "entity_type": "Employee", "entity_id": str(employee.id), "entity_name": employee.name, "issue": "No Manager assigned"})
        if not employee.territory_id:
            rows.append({"category": "Employee Assignment", "entity_type": "Employee", "entity_id": str(employee.id), "entity_name": employee.name, "issue": "No Territory assigned"})

    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="category", label="Category"), ReportColumn(key="entity_type", label="Type"),
        ReportColumn(key="entity_name", label="Record"), ReportColumn(key="issue", label="Issue"),
    ]
    by_category = Counter(row["category"] for row in rows)
    summary = [_summary_card(category, count) for category, count in by_category.items()] or [_summary_card("Issues Found", 0)]
    return columns, rows, summary


async def _ta_expenses_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(TaExpense).where(TaExpense.company_id == user.company_id)
    if filters.get("user_id"):
        stmt = stmt.where(TaExpense.user_id == filters["user_id"])
    if filters.get("status"):
        stmt = stmt.where(TaExpense.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(TaExpense.claim_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(TaExpense.claim_date <= filters["date_to"])
    items = list((await db.scalars(stmt.order_by(TaExpense.claim_date.desc()))).all())
    rows = [
        {
            "claim_date": r.claim_date.isoformat(),
            "employee": r.user.name if r.user else "-",
            "travel_mode": r.travel_mode,
            "route": f"{r.from_place or '-'} -> {r.to_place or '-'}",
            "distance_km": float(r.distance_km or 0),
            "ta_amount": float(r.ta_amount or 0),
            "da_amount": float(r.da_amount or 0),
            "other_amount": float(r.other_amount or 0),
            "total_amount": float(r.total_amount or 0),
            "status": r.status,
        }
        for r in items
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="claim_date", label="Date"),
        ReportColumn(key="employee", label="Employee"),
        ReportColumn(key="travel_mode", label="Mode"),
        ReportColumn(key="route", label="Route"),
        ReportColumn(key="distance_km", label="Km"),
        ReportColumn(key="ta_amount", label="TA (Rs.)"),
        ReportColumn(key="da_amount", label="DA (Rs.)"),
        ReportColumn(key="other_amount", label="Other (Rs.)"),
        ReportColumn(key="total_amount", label="Total (Rs.)"),
        ReportColumn(key="status", label="Status"),
    ]
    total_claimed = sum(r["total_amount"] for r in rows)
    total_approved = sum(r["total_amount"] for r in rows if r["status"] == "approved")
    return columns, rows, [_summary_card("Claims", len(rows)), _summary_card("Total Claimed", round(total_claimed, 2)), _summary_card("Approved", round(total_approved, 2))]


async def _leave_requests_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(LeaveRequest).where(LeaveRequest.company_id == user.company_id)
    if filters.get("user_id"):
        stmt = stmt.where(LeaveRequest.user_id == filters["user_id"])
    if filters.get("status"):
        stmt = stmt.where(LeaveRequest.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(LeaveRequest.start_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(LeaveRequest.end_date <= filters["date_to"])
    items = list((await db.scalars(stmt.order_by(LeaveRequest.start_date.desc()))).all())
    rows = [
        {
            "employee": r.user_name or "-",
            "leave_type": r.leave_type_name or "-",
            "start_date": r.start_date.isoformat(),
            "end_date": r.end_date.isoformat(),
            "total_days": r.total_days,
            "status": r.status,
            "reason": r.reason or "-",
        }
        for r in items
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="employee", label="Employee"),
        ReportColumn(key="leave_type", label="Leave Type"),
        ReportColumn(key="start_date", label="From"),
        ReportColumn(key="end_date", label="To"),
        ReportColumn(key="total_days", label="Days"),
        ReportColumn(key="status", label="Status"),
        ReportColumn(key="reason", label="Reason"),
    ]
    return columns, rows, [_summary_card("Leave Requests", len(rows)), _summary_card("Approved Days", sum(r["total_days"] for r in rows if r["status"] == "approved"))]


async def _attendance_imei_gps_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(Attendance).where(Attendance.company_id == user.company_id)
    if filters.get("user_id"):
        stmt = stmt.where(Attendance.user_id == filters["user_id"])
    if filters.get("status"):
        stmt = stmt.where(Attendance.status == filters["status"])
    if filters.get("date_from"):
        stmt = stmt.where(Attendance.attendance_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(Attendance.attendance_date <= filters["date_to"])
    items = list((await db.scalars(stmt.order_by(Attendance.attendance_date.desc()))).all())
    rows = [
        {
            "date": r.attendance_date.isoformat(),
            "employee": r.user.name if r.user else "-",
            "punch_in": r.punch_in_at.astimezone(DISPLAY_TZ).strftime("%H:%M:%S") if r.punch_in_at else "-",
            "punch_out": r.punch_out_at.astimezone(DISPLAY_TZ).strftime("%H:%M:%S") if r.punch_out_at else "-",
            "in_coords": f"{r.punch_in_latitude}, {r.punch_in_longitude}" if r.punch_in_latitude is not None else "-",
            "out_coords": f"{r.punch_out_latitude}, {r.punch_out_longitude}" if r.punch_out_latitude is not None else "-",
            "device_imei": r.punch_in_device_imei or r.punch_out_device_imei or "-",
            "hours": float(r.total_hours or 0),
            "late": "Yes" if r.is_late else "No",
            "status": r.status,
        }
        for r in items
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="date", label="Date"),
        ReportColumn(key="employee", label="Employee"),
        ReportColumn(key="punch_in", label="In"),
        ReportColumn(key="punch_out", label="Out"),
        ReportColumn(key="in_coords", label="In GPS"),
        ReportColumn(key="out_coords", label="Out GPS"),
        ReportColumn(key="device_imei", label="Device IMEI"),
        ReportColumn(key="hours", label="Hours"),
        ReportColumn(key="late", label="Late"),
        ReportColumn(key="status", label="Status"),
    ]
    return columns, rows, [_summary_card("Logs", len(rows)), _summary_card("With IMEI", sum(1 for r in rows if r["device_imei"] != "-")), _summary_card("Late", sum(1 for r in rows if r["late"] == "Yes"))]


async def _device_imei_compliance_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    users = list((await db.scalars(select(User).where(User.company_id == user.company_id, User.is_deleted.is_(False)).order_by(User.name.asc()))).all())
    rows = [
        {
            "employee": u.name,
            "email": u.email,
            "role": u.role.name if u.role else "-",
            "registered_imei": u.registered_device_imei or "Not Captured",
            "lock_enabled": "Locked" if u.device_lock_enabled else "Unlocked",
        }
        for u in users
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="employee", label="Employee"),
        ReportColumn(key="email", label="Email"),
        ReportColumn(key="role", label="Role"),
        ReportColumn(key="registered_imei", label="Registered IMEI"),
        ReportColumn(key="lock_enabled", label="Lock Status"),
    ]
    return columns, rows, [_summary_card("Staff", len(rows)), _summary_card("IMEI Registered", sum(1 for r in rows if r["registered_imei"] != "Not Captured"))]


async def _party_billing_dues_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(PartyMonthlyBill).where(PartyMonthlyBill.company_id == user.company_id)
    if filters.get("status"):
        stmt = stmt.where(PartyMonthlyBill.status == filters["status"])
    items = list((await db.scalars(stmt.order_by(PartyMonthlyBill.billing_month.desc(), PartyMonthlyBill.total_amount.desc()))).all())
    rows = [
        {
            "bill_number": b.bill_number,
            "billing_month": b.billing_month,
            "party_name": b.retailer.name if b.retailer else str(b.retailer_id),
            "orders_count": b.orders_count,
            "total_amount": float(b.total_amount or 0),
            "paid_amount": float(b.paid_amount or 0),
            "balance_amount": float(b.balance_amount or 0),
            "status": b.status,
        }
        for b in items
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="bill_number", label="Bill No"),
        ReportColumn(key="billing_month", label="Month"),
        ReportColumn(key="party_name", label="Party / Retailer"),
        ReportColumn(key="orders_count", label="Orders"),
        ReportColumn(key="total_amount", label="Total (Rs.)"),
        ReportColumn(key="paid_amount", label="Paid (Rs.)"),
        ReportColumn(key="balance_amount", label="Balance Due (Rs.)"),
        ReportColumn(key="status", label="Status"),
    ]
    return columns, rows, [_summary_card("Bills", len(rows)), _summary_card("Total Billed", round(sum(r["total_amount"] for r in rows), 2)), _summary_card("Balance Due", round(sum(r["balance_amount"] for r in rows), 2))]


async def _inventory_stock_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    products = list((await db.scalars(select(Product).where(Product.company_id == user.company_id, Product.is_deleted.is_(False), Product.is_active.is_(True)).order_by(Product.name.asc()))).all())
    rows = []
    for p in products:
        curr = float(p.current_stock or 0)
        reord = float(p.reorder_level or 10)
        st = "Out of Stock" if curr <= 0 else ("Low Stock" if curr <= reord else "In Stock")
        rows.append(
            {
                "product": p.name,
                "sku": p.sku or "-",
                "pack": p.pack or p.unit_of_measure or "-",
                "opening_stock": float(p.opening_stock or 0),
                "purchased_stock": float(p.purchased_stock or 0),
                "current_stock": curr,
                "reorder_level": reord,
                "status": st,
            }
        )
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="product", label="Product"),
        ReportColumn(key="sku", label="SKU"),
        ReportColumn(key="pack", label="Pack"),
        ReportColumn(key="opening_stock", label="Opening"),
        ReportColumn(key="purchased_stock", label="Stock In"),
        ReportColumn(key="current_stock", label="Available Stock"),
        ReportColumn(key="reorder_level", label="Reorder Level"),
        ReportColumn(key="status", label="Status"),
    ]
    return columns, rows, [_summary_card("Products", len(rows)), _summary_card("Total Units", round(sum(r["current_stock"] for r in rows), 2)), _summary_card("Low/Out of Stock", sum(1 for r in rows if r["status"] != "In Stock"))]


async def _mr_targets_achievement_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(MrTarget).where(MrTarget.company_id == user.company_id)
    if filters.get("user_id"):
        stmt = stmt.where(MrTarget.user_id == filters["user_id"])
    if filters.get("product_id"):
        stmt = stmt.where(MrTarget.product_id == filters["product_id"])
    items = list((await db.scalars(stmt.order_by(MrTarget.target_month.desc()))).all())
    rows = []
    for t in items:
        tq = float(t.target_quantity or 0)
        rq = float(t.received_quantity or 0)
        pct = round((rq / tq) * 100, 1) if tq > 0 else 0.0
        rows.append(
            {
                "month": t.target_month,
                "mr_name": t.user.name if t.user else "-",
                "product": t.product.name if t.product else "All Products",
                "target_qty": tq,
                "received_qty": rq,
                "achievement_pct": f"{pct}%",
                "target_amount": float(t.target_amount or 0),
            }
        )
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="month", label="Month"),
        ReportColumn(key="mr_name", label="MR / Employee"),
        ReportColumn(key="product", label="Product"),
        ReportColumn(key="target_qty", label="Target Qty"),
        ReportColumn(key="received_qty", label="Received Qty"),
        ReportColumn(key="achievement_pct", label="Achievement %"),
        ReportColumn(key="target_amount", label="Target Amt (Rs.)"),
    ]
    return columns, rows, [_summary_card("Targets", len(rows)), _summary_card("Target Qty", round(sum(r["target_qty"] for r in rows), 2)), _summary_card("Received Qty", round(sum(r["received_qty"] for r in rows), 2))]


async def _doctor_camps_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(DoctorCamp).where(DoctorCamp.company_id == user.company_id)
    if filters.get("date_from"):
        stmt = stmt.where(DoctorCamp.camp_date >= filters["date_from"])
    if filters.get("date_to"):
        stmt = stmt.where(DoctorCamp.camp_date <= filters["date_to"])
    items = list((await db.scalars(stmt.order_by(DoctorCamp.camp_date.desc()))).all())
    rows = [
        {
            "camp_date": c.camp_date.isoformat(),
            "doctor_name": c.doctor_name,
            "venue": c.venue,
            "start_time": c.start_time or "-",
            "end_time": c.end_time or "-",
            "patients": c.patients_attended,
            "prescriptions": c.prescriptions_generated,
            "business_pts": float(c.business_generated_pts or 0),
            "pob_amount": float(c.pob_amount or 0),
        }
        for c in items
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="camp_date", label="Camp Date"),
        ReportColumn(key="doctor_name", label="Doctor"),
        ReportColumn(key="venue", label="Venue"),
        ReportColumn(key="start_time", label="Start"),
        ReportColumn(key="end_time", label="End"),
        ReportColumn(key="patients", label="Patients"),
        ReportColumn(key="prescriptions", label="Rx Generated"),
        ReportColumn(key="business_pts", label="Business PTS (Rs.)"),
        ReportColumn(key="pob_amount", label="POB (Rs.)"),
    ]
    return columns, rows, [_summary_card("Camps", len(rows)), _summary_card("Patients", sum(r["patients"] for r in rows)), _summary_card("PTS Business", round(sum(r["business_pts"] for r in rows), 2))]


async def _doctor_brf_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(DoctorBrf).where(DoctorBrf.company_id == user.company_id)
    if filters.get("status"):
        stmt = stmt.where(DoctorBrf.status == filters["status"])
    items = list((await db.scalars(stmt.order_by(DoctorBrf.created_at.desc()))).all())
    rows = [
        {
            "doctor_name": b.doctor.name if b.doctor else "-",
            "purpose": b.purpose,
            "requested_amount": float(b.requested_amount or 0),
            "expected_business": float(b.expected_business or 0),
            "status": b.status,
            "remarks": b.remarks or "-",
        }
        for b in items
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="doctor_name", label="Doctor"),
        ReportColumn(key="purpose", label="Purpose"),
        ReportColumn(key="requested_amount", label="Requested (Rs.)"),
        ReportColumn(key="expected_business", label="Expected Business (Rs.)"),
        ReportColumn(key="status", label="Status"),
        ReportColumn(key="remarks", label="Remarks"),
    ]
    return columns, rows, [_summary_card("BRFs", len(rows)), _summary_card("Requested", round(sum(r["requested_amount"] for r in rows), 2)), _summary_card("Expected ROI", round(sum(r["expected_business"] for r in rows), 2))]


async def _doctor_chambers_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    locs = list((await db.scalars(select(DoctorPracticeLocation).where(DoctorPracticeLocation.company_id == user.company_id, DoctorPracticeLocation.is_deleted.is_(False)))).all())
    doc_ids = {l.doctor_id for l in locs}
    docs = {d.id: d.name for d in (await db.scalars(select(Doctor).where(Doctor.id.in_(doc_ids)))).all()} if doc_ids else {}
    rows = [
        {
            "doctor_name": docs.get(l.doctor_id, "-"),
            "chamber": l.clinic_name or "-",
            "location_type": l.location_type.value if hasattr(l.location_type, "value") else str(l.location_type),
            "address": l.address or "-",
            "city": l.city or "-",
            "coordinates": f"{l.latitude}, {l.longitude}" if l.latitude is not None else "-",
            "verification": l.location_verification_status or "unverified",
            "status": "Active" if l.is_active else "Inactive",
        }
        for l in locs
    ]
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="doctor_name", label="Doctor"),
        ReportColumn(key="chamber", label="Chamber / Clinic"),
        ReportColumn(key="location_type", label="Type"),
        ReportColumn(key="address", label="Address"),
        ReportColumn(key="city", label="City"),
        ReportColumn(key="coordinates", label="Coordinates"),
        ReportColumn(key="verification", label="Verification"),
        ReportColumn(key="status", label="Status"),
    ]
    return columns, rows, [_summary_card("Chambers", len(rows)), _summary_card("Doctors", len({r["doctor_name"] for r in rows}))]


async def _advertisements_performance_report(db: AsyncSession, user: User, filters: dict[str, Any]):
    stmt = select(Campaign).where((Campaign.owner_tenant_id == user.company_id) | (Campaign.owner_type == "PLATFORM"))
    if filters.get("status"):
        stmt = stmt.where(Campaign.status == filters["status"])
    items = list((await db.scalars(stmt.order_by(Campaign.created_at.desc()))).all())
    rows = []
    for c in items:
        imp = int(c.impressions_count or 0)
        clk = int(c.clicks_count or 0)
        ctr = round((clk / imp) * 100, 2) if imp > 0 else 0.0
        rows.append(
            {
                "title": c.title,
                "placement": c.placement,
                "status": c.status,
                "impressions": imp,
                "clicks": clk,
                "dismissals": int(c.dismissals_count or 0),
                "ctr_pct": f"{ctr}%",
            }
        )
    rows = _filter_rows(rows, filters.get("search"))
    columns = [
        ReportColumn(key="title", label="Campaign Title"),
        ReportColumn(key="placement", label="Placement"),
        ReportColumn(key="status", label="Status"),
        ReportColumn(key="impressions", label="Impressions"),
        ReportColumn(key="clicks", label="Clicks"),
        ReportColumn(key="dismissals", label="Dismissals"),
        ReportColumn(key="ctr_pct", label="CTR %"),
    ]
    return columns, rows, [_summary_card("Campaigns", len(rows)), _summary_card("Impressions", sum(r["impressions"] for r in rows)), _summary_card("Clicks", sum(r["clicks"] for r in rows))]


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
    "district_wise_survey_report": lambda db, user, filters: _territory_entry_group(db, user, filters, "district", "District"),
    "state_wise_survey_report": lambda db, user, filters: _territory_entry_group(db, user, filters, "state", "State"),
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
    "visit_summary_report": _visit_summary_report,
    "daily_visit_report": _daily_visit_report,
    "mr_wise_visit_report": _mr_wise_visit_report,
    "territory_wise_visit_report": _territory_wise_visit_report,
    "beat_wise_visit_report": _beat_wise_visit_report,
    "visit_status_report": _visit_status_report,
    "gps_compliance_report": _gps_compliance_report,
    "product_wise_stock_report": _product_wise_stock_report,
    "product_wise_monthly_sales_report": _product_wise_monthly_sales_report,
    "product_wise_orders_report": _product_wise_orders_report,
    "competitor_observation_summary": _competitor_observation_summary,
    "competitor_price_comparison": _competitor_price_comparison,
    "doctor_reference_summary": _doctor_reference_summary,
    "doctor_reference_history": _doctor_reference_history,
    "pending_order_report": _order_status_report("pending"),
    "cancelled_orders_report": _order_status_report("cancelled"),
    "delivered_orders_report": _order_status_report("delivered"),
    "order_tax_value_report": _order_tax_value_report,
    "monthly_attendance_report": _monthly_attendance_report,
    "missing_punchout_report": _missing_punchout_report,
    "working_hours_report": _working_hours_report,
    "master_data_quality_report": _master_data_quality_report,
    "ta_expenses_report": _ta_expenses_report,
    "leave_requests_report": _leave_requests_report,
    "attendance_imei_gps_report": _attendance_imei_gps_report,
    "device_imei_compliance_report": _device_imei_compliance_report,
    "party_billing_dues_report": _party_billing_dues_report,
    "inventory_stock_report": _inventory_stock_report,
    "mr_targets_achievement_report": _mr_targets_achievement_report,
    "doctor_camps_report": _doctor_camps_report,
    "doctor_brf_report": _doctor_brf_report,
    "doctor_chambers_report": _doctor_chambers_report,
    "advertisements_performance_report": _advertisements_performance_report,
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
