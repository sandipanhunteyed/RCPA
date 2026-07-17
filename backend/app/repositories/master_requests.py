from __future__ import annotations

import uuid

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.master_request import MasterRequest, MasterRequestComment, MasterRequestLink, MasterRequestStatus, MasterRequestType


class MasterRequestRepository:
    def _base_stmt(self) -> Select:
        return (
            select(MasterRequest)
            .options(
                selectinload(MasterRequest.requester),
                selectinload(MasterRequest.reviewer),
                selectinload(MasterRequest.values),
                selectinload(MasterRequest.comments).selectinload(MasterRequestComment.author),
                selectinload(MasterRequest.links).selectinload(MasterRequestLink.created_by),
            )
        )

    async def get(self, db: AsyncSession, *, company_id: uuid.UUID, request_id: uuid.UUID) -> MasterRequest | None:
        stmt = self._base_stmt().where(
            MasterRequest.company_id == company_id,
            MasterRequest.id == request_id,
            MasterRequest.is_deleted.is_(False),
        )
        return await db.scalar(stmt)

    async def list(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        requester_ids: set[uuid.UUID] | None = None,
        master_type: MasterRequestType | None = None,
        status: MasterRequestStatus | None = None,
        reviewer_user_id: uuid.UUID | None = None,
        search: str | None = None,
        page: int = 1,
        size: int = 20,
        sort: str = "-created_at",
    ) -> tuple[list[MasterRequest], int]:
        stmt = self._base_stmt().where(
            MasterRequest.company_id == company_id,
            MasterRequest.is_deleted.is_(False),
        )
        if requester_ids is not None:
            if not requester_ids:
                return [], 0
            stmt = stmt.where(MasterRequest.requester_user_id.in_(requester_ids))
        if master_type:
            stmt = stmt.where(MasterRequest.master_type == master_type.value)
        if status:
            stmt = stmt.where(MasterRequest.status == status.value)
        if reviewer_user_id:
            stmt = stmt.where(MasterRequest.reviewer_user_id == reviewer_user_id)
        if search:
            needle = f"%{search.strip().lower()}%"
            stmt = stmt.where(
                or_(
                    func.lower(MasterRequest.requested_name).like(needle),
                    func.lower(func.coalesce(MasterRequest.description, "")).like(needle),
                    func.lower(func.coalesce(MasterRequest.normalized_name, "")).like(needle),
                )
            )
        total = int((await db.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)
        sort_field = MasterRequest.created_at
        if sort.lstrip("-") == "submitted_at":
            sort_field = MasterRequest.submitted_at
        elif sort.lstrip("-") == "status":
            sort_field = MasterRequest.status
        stmt = stmt.order_by(sort_field.desc() if sort.startswith("-") else sort_field.asc())
        stmt = stmt.offset((page - 1) * size).limit(size)
        return list((await db.scalars(stmt)).all()), total

    async def list_pending_for_duplicate_check(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        master_type: MasterRequestType,
        exclude_request_id: uuid.UUID | None = None,
    ) -> list[MasterRequest]:
        pending = [
            MasterRequestStatus.DRAFT.value,
            MasterRequestStatus.SUBMITTED.value,
            MasterRequestStatus.UNDER_REVIEW.value,
            MasterRequestStatus.RETURNED.value,
        ]
        stmt = self._base_stmt().where(
            MasterRequest.company_id == company_id,
            MasterRequest.master_type == master_type.value,
            MasterRequest.status.in_(pending),
            MasterRequest.is_deleted.is_(False),
        )
        if exclude_request_id:
            stmt = stmt.where(MasterRequest.id != exclude_request_id)
        return list((await db.scalars(stmt.order_by(MasterRequest.created_at.desc()))).all())


master_request_repo = MasterRequestRepository()
