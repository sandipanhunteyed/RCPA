import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Competitor, Doctor, Product, Retailer
from app.models.survey import SurveyEntry
from app.models.user import User
from app.schemas.dashboard import ChartPoint, DashboardSummary


async def summary(db: AsyncSession, company_id: uuid.UUID) -> DashboardSummary:
    rows = (
        await db.execute(
            select(SurveyEntry.status, func.count())
            .where(SurveyEntry.company_id == company_id, SurveyEntry.is_deleted.is_(False))
            .group_by(SurveyEntry.status)
        )
    ).all()
    counts = {status.value: count for status, count in rows}
    total = sum(counts.values())
    return DashboardSummary(
        total_entries=total,
        draft=counts.get("draft", 0),
        submitted=counts.get("submitted", 0),
        archived=counts.get("archived", 0),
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
            select(Product.name, func.count(SurveyEntry.id))
            .join(SurveyEntry, SurveyEntry.product_id == Product.id)
            .where(Product.company_id == company_id, Product.is_deleted.is_(False), SurveyEntry.is_deleted.is_(False))
            .group_by(Product.name)
            .order_by(Product.name.asc())
        )
    ).all()
    return [ChartPoint(name=name, value=float(count)) for name, count in rows]


async def team_performance(db: AsyncSession, company_id: uuid.UUID) -> list[ChartPoint]:
    """Submission volume per field-staff user -- distinct from product_progress (which counts
    entries per Product). Was previously wired to product_progress by mistake."""
    rows = (
        await db.execute(
            select(User.name, func.count(SurveyEntry.id))
            .join(SurveyEntry, SurveyEntry.submitted_by == User.id)
            .where(User.company_id == company_id, User.is_deleted.is_(False), SurveyEntry.is_deleted.is_(False))
            .group_by(User.name)
            .order_by(func.count(SurveyEntry.id).desc())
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
