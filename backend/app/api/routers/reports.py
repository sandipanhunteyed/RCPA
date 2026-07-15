import csv
import io
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import db_session, require_permissions
from app.models.user import User
from app.schemas.report import ReportCatalogItem, ReportResult
from app.services import report_service
from app.services.export_service import pdf_table_response, xlsx_table_response

router = APIRouter(prefix="/reports", tags=["reports"])


def _filters(
    search: str | None,
    product_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    status: str | None,
    date_from: date | None,
    date_to: date | None,
) -> dict:
    return {
        "search": search,
        "product_id": product_id,
        "user_id": user_id,
        "territory_id": territory_id,
        "status": status,
        "date_from": date_from,
        "date_to": date_to,
    }


async def _report_for_export(
    report_key: str,
    search: str | None,
    product_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
    territory_id: uuid.UUID | None,
    status: str | None,
    date_from: date | None,
    date_to: date | None,
    db: AsyncSession,
    user: User,
) -> ReportResult:
    return await report_service.run_report(
        db,
        user,
        report_key,
        _filters(search, product_id, user_id, territory_id, status, date_from, date_to),
        1,
        5000,
    )


@router.get("/catalog", response_model=list[ReportCatalogItem])
async def catalog(user: User = Depends(require_permissions("reports.view"))):
    del user
    return report_service.list_catalog()


@router.get("/{report_key}", response_model=ReportResult)
async def get_report(
    report_key: str,
    page: int = 1,
    size: int = 20,
    search: str | None = None,
    product_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("reports.view")),
):
    try:
        return await report_service.run_report(
            db,
            user,
            report_key,
            _filters(search, product_id, user_id, territory_id, status, date_from, date_to),
            page,
            size,
        )
    except KeyError:
        raise HTTPException(404, "Report not found")


@router.get("/{report_key}/export.csv")
async def export_report_csv(
    report_key: str,
    search: str | None = None,
    product_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("reports.export")),
):
    try:
        result = await _report_for_export(report_key, search, product_id, user_id, territory_id, status, date_from, date_to, db, user)
    except KeyError:
        raise HTTPException(404, "Report not found")

    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=[column.label for column in result.columns])
    writer.writeheader()
    for row in result.rows:
        writer.writerow({column.label: row.get(column.key) for column in result.columns})
    data = buffer.getvalue()
    filename = f"{report_key}.csv"
    return StreamingResponse(iter([data]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/{report_key}/export.xlsx")
async def export_report_xlsx(
    report_key: str,
    search: str | None = None,
    product_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("reports.export")),
):
    try:
        result = await _report_for_export(report_key, search, product_id, user_id, territory_id, status, date_from, date_to, db, user)
    except KeyError:
        raise HTTPException(404, "Report not found")
    headers = [column.label for column in result.columns]
    rows = [[row.get(column.key) for column in result.columns] for row in result.rows]
    return xlsx_table_response(headers, rows, f"{report_key}.xlsx")


@router.get("/{report_key}/export.pdf")
async def export_report_pdf(
    report_key: str,
    search: str | None = None,
    product_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    territory_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("reports.export")),
):
    try:
        result = await _report_for_export(report_key, search, product_id, user_id, territory_id, status, date_from, date_to, db, user)
    except KeyError:
        raise HTTPException(404, "Report not found")
    headers = [column.label for column in result.columns]
    rows = [[row.get(column.key) for column in result.columns] for row in result.rows]
    return pdf_table_response(result.title, headers, rows, f"{report_key}.pdf")
