import uuid
from typing import Any, Generic, TypeVar

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

ModelT = TypeVar("ModelT")


class Repository(Generic[ModelT]):
    def __init__(self, model: type[ModelT]) -> None:
        self.model = model

    async def get(self, db: AsyncSession, item_id: uuid.UUID, company_id: uuid.UUID | None = None) -> ModelT | None:
        stmt = select(self.model).where(self.model.id == item_id)
        if company_id and hasattr(self.model, "company_id"):
            stmt = stmt.where(self.model.company_id == company_id)
        if hasattr(self.model, "is_deleted"):
            stmt = stmt.where(self.model.is_deleted.is_(False))
        return await db.scalar(stmt)

    async def list(
        self,
        db: AsyncSession,
        company_id: uuid.UUID | None,
        search: str | None,
        page: int,
        size: int,
        sort: str,
        filters: dict[str, Any] | None = None,
    ) -> tuple[list[ModelT], int]:
        stmt: Select = select(self.model)
        count_stmt: Select = select(func.count()).select_from(self.model)
        conditions = []
        if company_id and hasattr(self.model, "company_id"):
            conditions.append(self.model.company_id == company_id)
        if hasattr(self.model, "is_deleted"):
            # Default behavior (no explicit is_deleted filter) hides soft-deleted rows, same as
            # always. An explicit True/False in `filters["is_deleted"]` overrides that -- this is
            # the only way deleted rows ever become visible again, e.g. for a "Restore" workflow.
            requested_deleted = (filters or {}).get("is_deleted")
            conditions.append(self.model.is_deleted.is_(requested_deleted if requested_deleted is not None else False))
        if search:
            searchable = [
                getattr(self.model, attr)
                for attr in ("name", "email", "phone", "area", "doctor_code", "registration_number", "sku", "code", "pincode")
                if hasattr(self.model, attr)
            ]
            if searchable:
                conditions.append(or_(*[col.ilike(f"%{search}%") for col in searchable]))
        for key, value in (filters or {}).items():
            if key == "is_deleted":
                continue  # handled above, with its own default -- not a plain equality passthrough
            if value is not None and hasattr(self.model, key):
                conditions.append(getattr(self.model, key) == value)
        for condition in conditions:
            stmt = stmt.where(condition)
            count_stmt = count_stmt.where(condition)
        direction = "desc" if sort.startswith("-") else "asc"
        sort_key = sort[1:] if sort.startswith("-") else sort
        if hasattr(self.model, sort_key):
            sort_col = getattr(self.model, sort_key)
            stmt = stmt.order_by(sort_col.desc() if direction == "desc" else sort_col.asc())
        total = await db.scalar(count_stmt) or 0
        rows = (await db.scalars(stmt.offset((page - 1) * size).limit(size))).all()
        return list(rows), total
