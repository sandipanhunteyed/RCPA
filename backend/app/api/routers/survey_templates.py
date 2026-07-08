import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ListParams, assert_role, current_user, db_session
from app.models.survey import SurveyTemplate, SurveyTemplateField
from app.models.user import RoleCode, User
from app.repositories.survey import template_repo
from app.schemas.common import Page
from app.schemas.survey_template import ReorderRequest, TemplateCreate, TemplateFieldCreate, TemplateFieldRead, TemplateFieldUpdate, TemplateRead, TemplateUpdate
from app.services.audit_service import audit
from app.services.survey_template_service import add_field, create_template, reorder_fields, update_field, update_template

router = APIRouter(tags=["survey templates"])
ADMIN_ROLES = (RoleCode.ADMIN,)


@router.get("/survey-templates", response_model=Page)
async def list_templates(params: ListParams = Depends(), product_id: uuid.UUID | None = None, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> Page:
    items, total = await template_repo.list(db, user.company_id, params.search, params.page, params.size, params.sort, {"is_active": params.is_active, "product_id": product_id})
    return Page(items=[TemplateRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=params.page, size=params.size)


@router.post("/survey-templates", response_model=TemplateRead)
async def create(data: TemplateCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    return await create_template(db, user.company_id, user.id, data)


@router.get("/survey-templates/{template_id}", response_model=TemplateRead)
async def get(template_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    template = await template_repo.get(db, template_id, user.company_id)
    if not template:
        raise HTTPException(404, "Template not found")
    return template


@router.patch("/survey-templates/{template_id}", response_model=TemplateRead)
async def patch(template_id: uuid.UUID, data: TemplateUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    return await update_template(db, user.company_id, user.id, template_id, data)


@router.delete("/survey-templates/{template_id}")
async def delete(template_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    template = await template_repo.get(db, template_id, user.company_id)
    if not template:
        raise HTTPException(404, "Template not found")
    template.is_deleted = True
    template.is_active = False
    await audit(db, user.company_id, user.id, "survey_template", template.id, "delete")
    await db.commit()
    return {"ok": True}


@router.post("/survey-templates/{template_id}/fields", response_model=TemplateFieldRead)
async def create_field(template_id: uuid.UUID, data: TemplateFieldCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    return await add_field(db, user.company_id, user.id, template_id, data)


@router.patch("/survey-template-fields/{field_id}", response_model=TemplateFieldRead)
async def patch_field(field_id: uuid.UUID, data: TemplateFieldUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    return await update_field(db, user.company_id, user.id, field_id, data)


@router.delete("/survey-template-fields/{field_id}")
async def delete_field(field_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    field = await db.get(SurveyTemplateField, field_id)
    template = await db.get(SurveyTemplate, field.template_id) if field else None
    if not field or not template or template.company_id != user.company_id:
        raise HTTPException(404, "Field not found")
    field.is_active = False
    await audit(db, user.company_id, user.id, "survey_template_field", field.id, "delete")
    await db.commit()
    return {"ok": True}


@router.post("/survey-template-fields/reorder")
async def reorder(data: ReorderRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)):
    assert_role(user, *ADMIN_ROLES)
    return await reorder_fields(db, user.company_id, user.id, data)