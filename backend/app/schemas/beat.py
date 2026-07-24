import uuid

from pydantic import BaseModel, Field

from app.schemas.common import BaseRead


class BeatCreate(BaseModel):
    territory_id: uuid.UUID
    name: str = Field(min_length=1, max_length=160)
    code: str | None = None
    description: str | None = None
    is_active: bool = True


class BeatUpdate(BaseModel):
    territory_id: uuid.UUID | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    code: str | None = None
    description: str | None = None
    is_active: bool | None = None


class BeatRead(BaseRead):
    company_id: uuid.UUID
    territory_id: uuid.UUID
    name: str
    code: str | None = None
    description: str | None = None
