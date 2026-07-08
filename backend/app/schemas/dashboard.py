from pydantic import BaseModel


class DashboardSummary(BaseModel):
    total_entries: int
    draft: int
    submitted: int
    approved: int
    rejected: int


class ChartPoint(BaseModel):
    name: str
    value: float
