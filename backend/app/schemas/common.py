import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel):
    items: list[Any]
    total: int
    page: int
    size: int


class BaseRead(ORMModel):
    id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    is_active: bool = True
    is_deleted: bool = False


class MasterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    is_active: bool = True
    extra: dict[str, Any] | None = None


class MasterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=180)
    is_active: bool | None = None
    extra: dict[str, Any] | None = None
