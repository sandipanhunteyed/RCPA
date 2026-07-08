import uuid
from typing import Any

from pydantic import BaseModel

from app.models.survey import FieldType, OptionsSource
from app.schemas.common import ORMModel


class TemplateFieldCreate(BaseModel):
    field_key: str
    label: str
    field_type: FieldType = FieldType.TEXT
    required: bool = False
    sort_order: int = 0
    placeholder: str | None = None
    options_source: OptionsSource = OptionsSource.STATIC
    options_json: list[Any] | dict[str, Any] | None = None
    auto_master_mapping: str | None = None
    section: str | None = None
    is_active: bool = True


class TemplateFieldUpdate(BaseModel):
    field_key: str | None = None
    label: str | None = None
    field_type: FieldType | None = None
    required: bool | None = None
    sort_order: int | None = None
    placeholder: str | None = None
    options_source: OptionsSource | None = None
    options_json: list[Any] | dict[str, Any] | None = None
    auto_master_mapping: str | None = None
    section: str | None = None
    is_active: bool | None = None


class TemplateFieldRead(TemplateFieldCreate, ORMModel):
    id: uuid.UUID
    template_id: uuid.UUID


class TemplateCreate(BaseModel):
    product_id: uuid.UUID
    name: str
    description: str | None = None
    target_count: int = 40
    is_active: bool = True
    fields: list[TemplateFieldCreate] = []


class TemplateUpdate(BaseModel):
    product_id: uuid.UUID | None = None
    name: str | None = None
    description: str | None = None
    target_count: int | None = None
    is_active: bool | None = None


class TemplateRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    product_id: uuid.UUID
    name: str
    description: str | None = None
    target_count: int
    is_active: bool
    fields: list[TemplateFieldRead] = []


class ReorderField(BaseModel):
    field_id: uuid.UUID
    sort_order: int


class ReorderRequest(BaseModel):
    fields: list[ReorderField]
