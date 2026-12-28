from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html

from app.api.routers import auth, companies, competitors, dashboard, degrees, designations, divisions, doctors, employees, exports, hospitals, master_requests, notifications, permissions, products, regions, reminders, reports, retailers, roles, specialities, survey_entries, survey_templates, territories, users, workforce, zones
from app.api.routers import attendance
from app.api.routers import audit_logs
from app.api.routers import beats
from app.api.routers import brf
from app.api.routers import campaigns
from app.api.routers import commercial
from app.api.routers import doctor_operations
from app.api.routers import doctor_practice
from app.api.routers import field_visits
from app.api.routers import geofence
from app.api.routers import leave
from app.api.routers import location_intelligence
from app.api.routers import nearby
from app.api.routers import orders
from app.api.routers import product_prices
from app.api.routers import retailer_visit_children
from app.api.routers import retailer_visits
from app.api.routers import ta_expenses
from app.api.routers import tour_plans
from app.api.routers import visit_templates
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import register_exception_handlers
from app.core.request_context import reset_current_request, set_current_request
from app.core.security import decode_token_payload
from app.services.audit_service import audit

app = FastAPI(title=settings.app_name, version="1.0.0", openapi_url="/api/openapi.json", docs_url="/api/docs")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.backend_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
register_exception_handlers(app)


def _infer_audit_module(path: str) -> tuple[str, str]:
    clean = path.removeprefix("/api/").strip("/")
    seg = clean.split("/")[0] if clean else "system"
    mapping = {
        "orders": ("order", "orders"),
        "party-bills": ("party_bill", "billing"),
        "mr-targets": ("mr_target", "targets"),
        "inventory": ("inventory", "inventory"),
        "stock-ledger": ("stock_ledger", "inventory"),
        "stock-statements": ("stock_ledger", "inventory"),
        "doctor-visits": ("doctor_visit", "visits"),
        "stockist-visits": ("stockist_visit", "visits"),
        "retailer-visits": ("retailer_visit", "visits"),
        "meetings": ("field_meeting", "visits"),
        "doctor-camps": ("doctor_camp", "camps"),
        "doctor-brfs": ("doctor_brf", "brf"),
        "doctor-calls": ("doctor_visit", "visits"),
        "ta-expenses": ("ta_expense", "ta_expenses"),
        "tour-plans": ("tour_plan", "tour_plans"),
        "campaigns": ("campaign", "campaigns"),
        "attendance": ("attendance", "attendance"),
        "leaves": ("leave", "leave"),
        "users": ("users", "users"),
        "roles": ("roles", "roles"),
        "companies": ("companies", "masters"),
    }
    if seg in mapping:
        return mapping[seg]
    return (seg.replace("-", "_"), seg.replace("-", "_"))


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    token = set_current_request(request)
    try:
        response = await call_next(request)
        path = request.url.path
        should_auto_audit = (
            path.startswith("/api/")
            and not path.startswith("/api/auth/refresh")
            and not path.startswith("/api/audit-logs")
            and (request.method in {"POST", "PUT", "PATCH", "DELETE"} or "/export." in path)
            and not getattr(request.state, "audit_logged", False)
        )
        if should_auto_audit:
            auth_hdr = request.headers.get("authorization") or ""
            if auth_hdr.lower().startswith("bearer "):
                payload = decode_token_payload(auth_hdr.split(" ", 1)[1].strip(), "access")
                if payload and payload.get("sub"):
                    try:
                        import uuid as _uuid
                        from app.models.user import User as _User
                        uid = _uuid.UUID(str(payload["sub"]))
                        entity_type, mod = _infer_audit_module(path)
                        st = "success" if response.status_code < 400 else ("denied" if response.status_code in (401, 403) else "failed")
                        async for db in get_db():
                            u_obj = await db.get(_User, uid)
                            if u_obj:
                                await audit(
                                    db,
                                    u_obj.company_id,
                                    uid,
                                    entity_type,
                                    None,
                                    f"{request.method.lower()}.{entity_type}",
                                    after={"path": path, "status_code": response.status_code},
                                    request=request,
                                    entity_label=path,
                                    description=f"{request.method} {path} (HTTP {response.status_code})",
                                    status=st,
                                    module=mod,
                                )
                                await db.commit()
                            break
                    except Exception:
                        pass
    finally:
        reset_current_request(token)
    response.headers.setdefault("X-Request-ID", request.state.request_id)
    return response


api_prefix = "/api"
for router in [
    auth.router,
    companies.router,
    products.router,
    reminders.router,
    reports.router,
    retailers.router,
    competitors.router,
    doctors.router,
    doctor_practice.locations_router,
    doctor_practice.schedules_router,
    retailer_visits.router,
    retailer_visit_children.products_router,
    retailer_visit_children.competitors_router,
    retailer_visit_children.doctor_references_router,
    retailer_visit_children.prescriptions_router,
    visit_templates.router,
    hospitals.router,
    territories.router,
    beats.router,
    specialities.router,
    degrees.router,
    divisions.router,
    designations.router,
    zones.router,
    regions.router,
    users.router,
    employees.router,
    workforce.router,
    master_requests.router,
    roles.router,
    survey_templates.router,
    survey_entries.router,
    exports.router,
    dashboard.router,
    notifications.router,
    permissions.router,
    audit_logs.router,
    attendance.router,
    orders.router,
    leave.leave_types_router,
    leave.holidays_router,
    leave.router,
    product_prices.router,
    nearby.router,
    geofence.router,
    location_intelligence.router,
    doctor_operations.router,
    commercial.router,
    campaigns.router,
    campaigns.public_scan_router,
    ta_expenses.router,
    tour_plans.router,
    field_visits.router,
    brf.router,
]:
    app.include_router(router, prefix=api_prefix)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/docs", include_in_schema=False)
async def docs_alias():
    return get_swagger_ui_html(
        openapi_url="/api/openapi.json",
        title=f"{settings.app_name} - Swagger UI",
    )
