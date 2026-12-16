import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.models.master import Product
from app.models.user import User
from app.models.visit_template import REQUIRED_SECTION_DEFAULTS, VisitTemplate, VisitTemplateField, VisitTemplateSection, VisitTemplateVersion
from app.schemas.common import Page
from app.schemas.visit_template import (
    ReorderVisitFieldsRequest,
    ReorderVisitSectionsRequest,
    VisitTemplateActiveProductsUpdate,
    VisitTemplateCloneRequest,
    VisitTemplateCreate,
    VisitTemplateDetailRead,
    VisitTemplateFieldCreate,
    VisitTemplateFieldRead,
    VisitTemplateFieldUpdate,
    VisitTemplateRead,
    VisitTemplateSectionRead,
    VisitTemplateSectionUpdate,
    VisitTemplateUpdate,
)
from app.services.visit_template_service import (
    activate_template,
    clone_template,
    create_field,
    create_template,
    delete_field,
    delete_template,
    get_template_detail,
    list_templates,
    reorder_fields,
    reorder_sections,
    set_active_products,
    update_field,
    update_section,
    update_template,
)

router = APIRouter(tags=["visit-templates"])


async def _detail_payload(db: AsyncSession, template: VisitTemplate) -> dict:
    product_ids = [row.product_id for row in template.active_products]
    products = {item.id: item for item in (await db.scalars(select(Product).where(Product.id.in_(product_ids)))).all()} if product_ids else {}
    detail = VisitTemplateDetailRead.model_validate(template).model_dump(mode="json")
    detail["active_products"] = [
        {"id": str(row.id), "product_id": str(row.product_id), "product_name": products[row.product_id].name if row.product_id in products else "Unknown product"}
        for row in template.active_products
    ]
    detail["visit_type"] = template.visit_type
    detail["version_number"] = template.version_number
    return detail


async def _ensure_visit_type_defaults(db: AsyncSession, company_id: uuid.UUID) -> None:
    existing_types = set(
        (
            await db.scalars(
                select(VisitTemplate.visit_type).where(
                    VisitTemplate.company_id == company_id,
                    VisitTemplate.is_deleted.is_(False),
                )
            )
        ).all()
    )
    defaults = [
        ("retailer", "Standard Retailer Visit", "RCPA Chemist / Retailer visit workflow (no doctor section)", {"visit_context", "product_observation", "competitor_observation", "visit_outcome", "attachments"}),
        ("doctor", "Standard Doctor Visit", "Doctor call, detailing, samples, and follow-up workflow", {"visit_context", "product_observation", "visit_outcome", "attachments"}),
        ("stockist", "Standard Stockist Visit", "Stockist daily visit with POB and stock check", {"visit_context", "product_observation", "visit_outcome", "attachments"}),
    ]
    created = False
    for vtype, name, desc_text, enabled_keys in defaults:
        if vtype in existing_types:
            continue
        tpl = VisitTemplate(
            company_id=company_id,
            name=name,
            description=desc_text,
            visit_type=vtype,
            version_number=1,
            is_default=True,
            is_active=True,
        )
        db.add(tpl)
        await db.flush()
        for idx, sec in enumerate(REQUIRED_SECTION_DEFAULTS):
            db.add(
                VisitTemplateSection(
                    visit_template_id=tpl.id,
                    section_key=sec["section_key"],
                    label=sec["label"],
                    icon=sec["icon"],
                    sort_order=idx,
                    is_enabled=sec["section_key"] in enabled_keys,
                )
            )
        created = True
    if created:
        await db.commit()


@router.get("/visit-templates", response_model=Page)
async def list_visit_templates(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    visit_type: str | None = Query(None),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    await _ensure_visit_type_defaults(db, user.company_id)
    items, total = await list_templates(db, user, page=page, size=size)
    if visit_type:
        items = [it for it in items if it.visit_type == visit_type]
        total = len(items)
    return Page(items=[VisitTemplateRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.post("/visit-templates", response_model=VisitTemplateDetailRead)
async def create_visit_template(data: VisitTemplateCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    template = await create_template(db, user, data)
    return await _detail_payload(db, template)


@router.get("/visit-templates/{template_id}", response_model=VisitTemplateDetailRead)
async def get_visit_template(template_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    template = await get_template_detail(db, user, template_id)
    return await _detail_payload(db, template)


@router.patch("/visit-templates/{template_id}", response_model=VisitTemplateDetailRead)
async def update_visit_template(template_id: uuid.UUID, data: VisitTemplateUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    template = await update_template(db, user, template_id, data)
    return await _detail_payload(db, template)


@router.delete("/visit-templates/{template_id}")
async def delete_visit_template(template_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    await delete_template(db, user, template_id)
    return {"ok": True}


@router.post("/visit-templates/{template_id}/clone", response_model=VisitTemplateDetailRead)
async def clone_visit_template(template_id: uuid.UUID, data: VisitTemplateCloneRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    clone = await clone_template(db, user, template_id, data)
    return await _detail_payload(db, clone)


@router.post("/visit-templates/{template_id}/activate", response_model=VisitTemplateDetailRead)
async def activate_visit_template(template_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict:
    template = await activate_template(db, user, template_id)
    return await _detail_payload(db, template)


@router.patch("/visit-templates/{template_id}/sections/{section_id}", response_model=VisitTemplateSectionRead)
async def update_visit_template_section(
    template_id: uuid.UUID, section_id: uuid.UUID, data: VisitTemplateSectionUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> VisitTemplateSection:
    return await update_section(db, user, template_id, section_id, data)


@router.post("/visit-templates/{template_id}/sections/reorder")
async def reorder_visit_template_sections(
    template_id: uuid.UUID, data: ReorderVisitSectionsRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> list[VisitTemplateSectionRead]:
    sections = await reorder_sections(db, user, template_id, data)
    return [VisitTemplateSectionRead.model_validate(section) for section in sections]


@router.post("/visit-templates/{template_id}/fields", response_model=VisitTemplateFieldRead)
async def create_visit_template_field(
    template_id: uuid.UUID, data: VisitTemplateFieldCreate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> VisitTemplateField:
    return await create_field(db, user, template_id, data)


@router.patch("/visit-template-fields/{field_id}", response_model=VisitTemplateFieldRead)
async def update_visit_template_field(field_id: uuid.UUID, data: VisitTemplateFieldUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> VisitTemplateField:
    return await update_field(db, user, field_id, data)


@router.delete("/visit-template-fields/{field_id}")
async def delete_visit_template_field(field_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    await delete_field(db, user, field_id)
    return {"ok": True}


@router.post("/visit-templates/{template_id}/fields/reorder")
async def reorder_visit_template_fields(
    template_id: uuid.UUID, data: ReorderVisitFieldsRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> list[VisitTemplateFieldRead]:
    fields = await reorder_fields(db, user, template_id, data)
    return [VisitTemplateFieldRead.model_validate(field) for field in fields]


@router.put("/visit-templates/{template_id}/active-products", response_model=VisitTemplateDetailRead)
async def set_visit_template_active_products(
    template_id: uuid.UUID, data: VisitTemplateActiveProductsUpdate, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)
) -> dict:
    await set_active_products(db, user, template_id, data)
    template = await get_template_detail(db, user, template_id)
    return await _detail_payload(db, template)


class VisitTypeUpdate(BaseModel):
    visit_type: str


@router.patch("/visit-templates/{template_id}/visit-type")
async def set_visit_template_type(
    template_id: uuid.UUID,
    data: VisitTypeUpdate,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    if data.visit_type not in {"retailer", "doctor", "stockist"}:
        raise HTTPException(400, "visit_type must be retailer, doctor, or stockist")
    template = await get_template_detail(db, user, template_id)
    template.visit_type = data.visit_type
    await db.commit()
    return {"id": str(template.id), "visit_type": template.visit_type, "version_number": template.version_number}


@router.post("/visit-templates/{template_id}/publish-version")
async def publish_visit_template_version(
    template_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict:
    template = await get_template_detail(db, user, template_id)
    next_ver = (template.version_number or 0) + 1
    template.version_number = next_ver
    snapshot = await _detail_payload(db, template)
    ver = VisitTemplateVersion(
        company_id=user.company_id,
        template_id=template.id,
        visit_type=template.visit_type,
        version_number=next_ver,
        snapshot_json=snapshot,
        created_by_user_id=user.id,
        created_at=datetime.now(timezone.utc),
    )
    db.add(ver)
    await db.commit()
    return {
        "id": str(ver.id),
        "template_id": str(template.id),
        "visit_type": ver.visit_type,
        "version_number": ver.version_number,
        "created_at": ver.created_at.isoformat(),
    }


@router.get("/visit-templates/{template_id}/versions")
async def list_visit_template_versions(
    template_id: uuid.UUID,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(VisitTemplateVersion)
            .where(VisitTemplateVersion.company_id == user.company_id, VisitTemplateVersion.template_id == template_id)
            .order_by(desc(VisitTemplateVersion.version_number))
        )
    ).all()
    return [
        {
            "id": str(r.id),
            "template_id": str(r.template_id),
            "visit_type": r.visit_type,
            "version_number": r.version_number,
            "snapshot_json": r.snapshot_json,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
