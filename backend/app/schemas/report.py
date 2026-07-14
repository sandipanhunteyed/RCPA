from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class ReportCatalogItem(BaseModel):
    key: str
    title: str
    description: str
    category: str
    required_permission: str
    available_filters: list[str] = []
    supported_exports: list[str] = []


class ReportColumn(BaseModel):
    key: str
    label: str


class ReportSummaryCard(BaseModel):
    label: str
    value: str | int | float
    helper: str | None = None


class ReportResult(BaseModel):
    key: str
    title: str
    description: str
    category: str
    columns: list[ReportColumn]
    rows: list[dict[str, Any]]
    total: int
    page: int
    size: int
    available_filters: list[str] = []
    supported_exports: list[str] = []
    summary_cards: list[ReportSummaryCard] = []
