from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.models.user import User
from app.schemas.dashboard import ChartPoint, DashboardSummary
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummary)
async def summary(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await dashboard_service.summary(db, user.company_id)


@router.get("/product-progress", response_model=list[ChartPoint])
async def product_progress(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await dashboard_service.product_progress(db, user.company_id)


@router.get("/team-performance", response_model=list[ChartPoint])
async def team_performance(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await dashboard_service.product_progress(db, user.company_id)


@router.get("/competitor-price-comparison", response_model=list[ChartPoint])
async def competitor_price_comparison(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await dashboard_service.competitor_prices(db, user.company_id)


@router.get("/doctor-coverage", response_model=list[ChartPoint])
async def doctor_coverage(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await dashboard_service.doctor_coverage(db, user.company_id)


@router.get("/retailer-coverage", response_model=list[ChartPoint])
async def retailer_coverage(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    return await dashboard_service.retailer_coverage(db, user.company_id)
