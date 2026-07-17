from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.models.master_request import MasterRequestStatus, MasterRequestType
from app.schemas.common import ORMModel, Page


class MasterRequestCreate(BaseModel):
    master_type: MasterRequestType
    description: str | None = None
    values: dict[str, Any] = Field(default_factory=dict)


class MasterRequestUpdate(BaseModel):
    description: str | None = None
    values: dict[str, Any] | None = None


class MasterRequestDuplicateCheck(BaseModel):
    master_type: MasterRequestType
    values: dict[str, Any] = Field(default_factory=dict)
    request_id: uuid.UUID | None = None


class MasterRequestStartReview(BaseModel):
    reviewer_user_id: uuid.UUID | None = None
    comment: str | None = None


class MasterRequestRejectPayload(BaseModel):
    reason: str = Field(min_length=1)


class MasterRequestReturnPayload(BaseModel):
    reason: str = Field(min_length=1)


class MasterRequestMergePayload(BaseModel):
    existing_master_id: uuid.UUID
    comment: str | None = None


class DuplicateMatchRead(BaseModel):
    source: str
    entity_type: str
    entity_id: uuid.UUID | None = None
    label: str
    reason: str
    score: int = 0


class MasterRequestValueRead(ORMModel):
    id: uuid.UUID
    field_key: str
    field_label: str | None = None
    value_text: str | None = None
    value_json: Any | None = None
    sort_order: int
    created_at: datetime
    updated_at: datetime


class MasterRequestCommentRead(ORMModel):
    id: uuid.UUID
    author_user_id: uuid.UUID
    author_name: str
    body: str
    is_internal: bool
    status_marker: str | None = None
    created_at: datetime
    updated_at: datetime


class MasterRequestLinkRead(ORMModel):
    id: uuid.UUID
    link_type: str
    target_entity_type: str
    target_entity_id: uuid.UUID | None = None
    target_label: str | None = None
    link_metadata: dict[str, Any] | None = None
    created_at: datetime
    updated_at: datetime


class MasterRequestSummaryRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    requester_user_id: uuid.UUID
    requester_name: str
    reviewer_user_id: uuid.UUID | None = None
    reviewer_name: str | None = None
    master_type: MasterRequestType
    status: MasterRequestStatus
    requested_name: str
    description: str | None = None
    duplicate_snapshot: dict[str, Any] | None = None
    created_master_type: str | None = None
    created_master_id: uuid.UUID | None = None
    submitted_at: datetime | None = None
    reviewed_at: datetime | None = None
    resolved_at: datetime | None = None
    cancelled_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class MasterRequestDetailRead(MasterRequestSummaryRead):
    values: list[MasterRequestValueRead] = Field(default_factory=list)
    comments: list[MasterRequestCommentRead] = Field(default_factory=list)
    links: list[MasterRequestLinkRead] = Field(default_factory=list)
    duplicate_matches: list[DuplicateMatchRead] = Field(default_factory=list)


class MasterRequestPage(Page):
    items: list[MasterRequestSummaryRead]


class MasterRequestDuplicateCheckRead(BaseModel):
    master_type: MasterRequestType
    requested_name: str
    normalized_name: str
    matches: list[DuplicateMatchRead] = Field(default_factory=list)


class MasterRequestActionResult(BaseModel):
    request: MasterRequestDetailRead
    message: str

