import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Competitor, Doctor, Product, Retailer
from app.models.retailer_visit import RetailerVisit, RetailerVisitProduct, VisitStatus
from app.models.user import User
from app.schemas.dashboard import ChartPoint, DashboardSummary


async def summary(db: AsyncSession, company_id: uuid.UUID) -> DashboardSummary:
    rows = (
        await db.execute(
            select(RetailerVisit.status, func.count())
            .where(RetailerVisit.company_id == company_id)
            .group_by(RetailerVisit.status)
        )
    ).all()
    counts = {str(status): int(count) for status, count in rows}
    draft_count = (
        counts.get(VisitStatus.DRAFT.value, 0)
        + counts.get(VisitStatus.CHECKED_IN.value, 0)
        + counts.get(VisitStatus.IN_PROGRESS.value, 0)
    )
    submitted_count = counts.get(VisitStatus.SUBMITTED.value, 0)
    cancelled_count = counts.get(VisitStatus.CANCELLED.value, 0)
    total = draft_count + submitted_count + cancelled_count
    return DashboardSummary(
        total_entries=total,
        draft=draft_count,
        submitted=submitted_count,
        archived=cancelled_count,
    )


async def simple_count_by(db: AsyncSession, company_id: uuid.UUID, model, name_col="name") -> list[ChartPoint]:
    rows = (
        await db.execute(
            select(getattr(model, name_col), func.count())
            .where(model.company_id == company_id, model.is_deleted.is_(False))
            .group_by(getattr(model, name_col))
            .limit(20)
        )
    ).all()
    return [ChartPoint(name=name or "Unknown", value=float(count)) for name, count in rows]


async def product_progress(db: AsyncSession, company_id: uuid.UUID) -> list[ChartPoint]:
    rows = (
        await db.execute(
            select(Product.name, func.count(RetailerVisitProduct.id))
            .join(RetailerVisitProduct, RetailerVisitProduct.product_id == Product.id)
            .join(RetailerVisit, RetailerVisit.id == RetailerVisitProduct.retailer_visit_id)
            .where(
                Product.company_id == company_id,
                Product.is_deleted.is_(False),
                RetailerVisit.status != VisitStatus.CANCELLED.value,
            )
            .group_by(Product.name)
            .order_by(Product.name.asc())
        )
    ).all()
    return [ChartPoint(name=name, value=float(count)) for name, count in rows]


async def team_performance(db: AsyncSession, company_id: uuid.UUID) -> list[ChartPoint]:
    """Visit volume per field-staff user from RetailerVisit."""
    rows = (
        await db.execute(
            select(User.name, func.count(RetailerVisit.id))
            .join(RetailerVisit, RetailerVisit.mr_user_id == User.id)
            .where(
                User.company_id == company_id,
                User.is_deleted.is_(False),
                RetailerVisit.status != VisitStatus.CANCELLED.value,
            )
            .group_by(User.name)
            .order_by(func.count(RetailerVisit.id).desc())
            .limit(20)
        )
    ).all()
    return [ChartPoint(name=name, value=float(count)) for name, count in rows]


async def competitor_prices(db: AsyncSession, company_id: uuid.UUID) -> list[ChartPoint]:
    rows = (
        await db.execute(
            select(Competitor.name, func.avg(Competitor.mrp))
            .where(Competitor.company_id == company_id, Competitor.is_deleted.is_(False), Competitor.mrp.is_not(None))
            .group_by(Competitor.name)
        )
    ).all()
    return [ChartPoint(name=name, value=float(avg or 0)) for name, avg in rows]


async def retailer_coverage(db: AsyncSession, company_id: uuid.UUID) -> list[ChartPoint]:
    return await simple_count_by(db, company_id, Retailer)


async def doctor_coverage(db: AsyncSession, company_id: uuid.UUID) -> list[ChartPoint]:
    return await simple_count_by(db, company_id, Doctor)
