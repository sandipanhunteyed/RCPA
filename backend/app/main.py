from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routers import auth, companies, competitors, dashboard, degrees, doctors, exports, hospitals, products, retailers, roles, specialities, survey_entries, survey_templates, territories, users
from app.core.config import settings
from app.core.exceptions import register_exception_handlers

app = FastAPI(title=settings.app_name, version="1.0.0", openapi_url="/api/openapi.json", docs_url="/api/docs")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.backend_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
register_exception_handlers(app)

api_prefix = "/api"
for router in [
    auth.router,
    companies.router,
    products.router,
    retailers.router,
    competitors.router,
    doctors.router,
    hospitals.router,
    territories.router,
    specialities.router,
    degrees.router,
    users.router,
    roles.router,
    survey_templates.router,
    survey_entries.router,
    exports.router,
    dashboard.router,
]:
    app.include_router(router, prefix=api_prefix)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
