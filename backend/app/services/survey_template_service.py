import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.survey import SurveyTemplate, SurveyTemplateField
from app.schemas.survey_template import ReorderRequest, TemplateCreate, TemplateFieldCreate, TemplateFieldUpdate, TemplateUpdate
from app.services.audit_service import audit


async def create_template(db: AsyncSession, company_id: uuid.UUID, actor_id: uuid.UUID, data: TemplateCreate) -> SurveyTemplate:
    template = SurveyTemplate(company_id=company_id, **data.model_dump(exclude={"fields"}))
    for field in data.fields:
        template.fields.append(SurveyTemplateField(**field.model_dump()))
    db.add(template)
    await db.flush()
    await audit(db, company_id, actor_id, "survey_template", template.id, "create", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(template)
    return template


async def add_field(db: AsyncSession, company_id: uuid.UUID, actor_id: uuid.UUID, template_id: uuid.UUID, data: TemplateFieldCreate) -> SurveyTemplateField:
    template = await db.scalar(select(SurveyTemplate).where(SurveyTemplate.id == template_id, SurveyTemplate.company_id == company_id, SurveyTemplate.is_deleted.is_(False)))
    if not template:
        raise HTTPException(404, "Template not found")
    field = SurveyTemplateField(template_id=template_id, **data.model_dump())
    db.add(field)
    await db.flush()
    await audit(db, company_id, actor_id, "survey_template_field", field.id, "create", after=data.model_dump(mode="json"))
    await db.commit()
    await db.refresh(field)
    return field


async def update_template(db: AsyncSession, company_id: uuid.UUID, actor_id: uuid.UUID, template_id: uuid.UUID, data: TemplateUpdate) -> SurveyTemplate:
    template = await db.get(SurveyTemplate, template_id)
    if not template or template.company_id != company_id or template.is_deleted:
        raise HTTPException(404, "Template not found")
    before = {"name": template.name, "is_active": template.is_active}
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(template, key, value)
    await audit(db, company_id, actor_id, "survey_template", template.id, "update", before=before, after=data.model_dump(exclude_unset=True, mode="json"))
    await db.commit()
    await db.refresh(template)
    return template


async def update_field(db: AsyncSession, company_id: uuid.UUID, actor_id: uuid.UUID, field_id: uuid.UUID, data: TemplateFieldUpdate) -> SurveyTemplateField:
    field = await db.get(SurveyTemplateField, field_id)
    template = await db.get(SurveyTemplate, field.template_id) if field else None
    if not field or not template or template.company_id != company_id:
        raise HTTPException(404, "Field not found")
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(field, key, value)
    await audit(db, company_id, actor_id, "survey_template_field", field.id, "update", after=data.model_dump(exclude_unset=True, mode="json"))
    await db.commit()
    await db.refresh(field)
    return field


async def reorder_fields(db: AsyncSession, company_id: uuid.UUID, actor_id: uuid.UUID, data: ReorderRequest) -> dict[str, bool]:
    for item in data.fields:
        field = await db.get(SurveyTemplateField, item.field_id)
        if field:
            template = await db.get(SurveyTemplate, field.template_id)
            if template and template.company_id == company_id:
                field.sort_order = item.sort_order
    await audit(db, company_id, actor_id, "survey_template_field", None, "reorder", after=data.model_dump(mode="json"))
    await db.commit()
    return {"ok": True}
