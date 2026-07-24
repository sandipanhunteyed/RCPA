import uuid

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import assert_role
from app.models.master import Product
from app.models.user import RoleCode, User
from app.models.visit_template import REQUIRED_SECTION_DEFAULTS, VisitTemplate, VisitTemplateActiveProduct, VisitTemplateField, VisitTemplateSection
from app.schemas.visit_template import (
    ReorderVisitFieldsRequest,
    ReorderVisitSectionsRequest,
    VisitTemplateActiveProductsUpdate,
    VisitTemplateCloneRequest,
    VisitTemplateCreate,
    VisitTemplateFieldCreate,
    VisitTemplateFieldUpdate,
    VisitTemplateSectionUpdate,
    VisitTemplateUpdate,
)
from app.services.audit_service import audit

ADMIN_ROLES = (RoleCode.ADMIN,)

# Retailer Visit's structurally fixed relational columns (Phase 3). These are never
# represented as configurable visit_template_fields rows -- attempting to add one here
# is rejected outright rather than merely hidden or made optional.
CORE_VISIT_FIELD_KEYS = {
    "company_id",
    "retailer_id",
    "territory_id",
    "beat_id",
    "mr_user_id",
    "visit_date",
    "status",
    "visit_reference",
}


def _assert_admin(actor: User) -> None:
    assert_role(actor, *ADMIN_ROLES)


def _seed_sections(template: VisitTemplate) -> None:
    for index, defaults in enumerate(REQUIRED_SECTION_DEFAULTS, start=1):
        template.sections.append(
            VisitTemplateSection(section_key=defaults["section_key"], label=defaults["label"], icon=defaults.get("icon"), sort_order=index)
        )


async def _get_template(db: AsyncSession, company_id: uuid.UUID, template_id: uuid.UUID) -> VisitTemplate:
    template = await db.scalar(
        select(VisitTemplate).where(VisitTemplate.id == template_id, VisitTemplate.company_id == company_id, VisitTemplate.is_deleted.is_(False))
    )
    if not template:
        raise HTTPException(404, "Visit template not found")
    return template


async def _clear_other_defaults(db: AsyncSession, company_id: uuid.UUID, keep_id: uuid.UUID) -> None:
    rows = list(
        (
            await db.scalars(
                select(VisitTemplate).where(
                    VisitTemplate.company_id == company_id,
                    VisitTemplate.is_default.is_(True),
                    VisitTemplate.is_deleted.is_(False),
                    VisitTemplate.id != keep_id,
                )
            )
        ).all()
    )
    for row in rows:
        row.is_default = False
    # Flush the clears in their own statement batch before any caller sets a new default to
    # True -- otherwise both UPDATEs can land in the same flush and transiently violate the
    # partial unique index (at most one is_default per company) before Postgres sees the clear.
    await db.flush()


async def create_template(db: AsyncSession, actor: User, data: VisitTemplateCreate) -> VisitTemplate:
    _assert_admin(actor)
    existing_default = await db.scalar(
        select(VisitTemplate.id).where(VisitTemplate.company_id == actor.company_id, VisitTemplate.is_default.is_(True), VisitTemplate.is_deleted.is_(False))
    )
    make_default = data.is_default or existing_default is None

    payload = data.model_dump(exclude={"is_default", "role_visibility"}, mode="json")
    template = VisitTemplate(company_id=actor.company_id, **payload)
    if data.role_visibility is not None:
        template.role_visibility = data.role_visibility
    _seed_sections(template)
    db.add(template)
    await db.flush()

    if make_default:
        await _clear_other_defaults(db, actor.company_id, template.id)
        template.is_default = True
        template.is_active = True

    await audit(db, actor.company_id, actor.id, "visit_template", template.id, "visit_template.created", after={"name": template.name, "is_default": template.is_default})
    await db.commit()
    await db.refresh(template)
    return template


async def list_templates(db: AsyncSession, actor: User, *, page: int, size: int) -> tuple[list[VisitTemplate], int]:
    _assert_admin(actor)
    conditions = [VisitTemplate.company_id == actor.company_id, VisitTemplate.is_deleted.is_(False)]
    total = int((await db.scalar(select(func.count()).select_from(VisitTemplate).where(*conditions))) or 0)
    rows = list(
        (
            await db.scalars(
                select(VisitTemplate).where(*conditions).order_by(VisitTemplate.is_default.desc(), VisitTemplate.name).offset((page - 1) * size).limit(size)
            )
        ).all()
    )
    return rows, total


async def get_template_detail(db: AsyncSession, actor: User, template_id: uuid.UUID) -> VisitTemplate:
    _assert_admin(actor)
    return await _get_template(db, actor.company_id, template_id)


async def update_template(db: AsyncSession, actor: User, template_id: uuid.UUID, data: VisitTemplateUpdate) -> VisitTemplate:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    payload = data.model_dump(exclude_unset=True, mode="json")
    if payload.get("is_active") is False and template.is_default:
        raise HTTPException(422, "Cannot deactivate the default template; activate another template first")
    before = {"name": template.name, "is_active": template.is_active}
    for key, value in payload.items():
        setattr(template, key, value)
    template.version += 1
    await audit(db, actor.company_id, actor.id, "visit_template", template.id, "visit_template.updated", before=before, after=payload, entity_label=template.name)
    await db.commit()
    await db.refresh(template)
    return template


async def delete_template(db: AsyncSession, actor: User, template_id: uuid.UUID) -> None:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    if template.is_default:
        raise HTTPException(422, "Cannot delete the default template; activate another template first")
    template.is_deleted = True
    template.is_active = False
    await audit(db, actor.company_id, actor.id, "visit_template", template.id, "visit_template.deleted", entity_label=template.name)
    await db.commit()


async def clone_template(db: AsyncSession, actor: User, template_id: uuid.UUID, data: VisitTemplateCloneRequest) -> VisitTemplate:
    _assert_admin(actor)
    source = await _get_template(db, actor.company_id, template_id)
    name = data.name or f"{source.name} (Copy)"

    clone = VisitTemplate(
        company_id=actor.company_id,
        name=name,
        description=source.description,
        is_default=False,
        is_active=True,
        version=1,
        gps_required=source.gps_required,
        checkin_required=source.checkin_required,
        checkout_required=source.checkout_required,
        minimum_accuracy=source.minimum_accuracy,
        allowed_radius=source.allowed_radius,
        radius_behavior=source.radius_behavior,
        manual_override_allowed=source.manual_override_allowed,
        manual_override_reason_required=source.manual_override_reason_required,
        draft_enabled=source.draft_enabled,
        auto_start_after_checkin=source.auto_start_after_checkin,
        allow_cancel=source.allow_cancel,
        allow_duplicate_visit_same_day=source.allow_duplicate_visit_same_day,
        require_visit_outcome=source.require_visit_outcome,
        require_product=source.require_product,
        require_doctor_reference=source.require_doctor_reference,
        require_prescription=source.require_prescription,
        attachments_enabled=source.attachments_enabled,
        max_files=source.max_files,
        allowed_extensions=list(source.allowed_extensions) if source.allowed_extensions else None,
        maximum_size=source.maximum_size,
        photo_required=source.photo_required,
        notify_manager_submit=source.notify_manager_submit,
        notify_admin_submit=source.notify_admin_submit,
        notify_mr_approval=source.notify_mr_approval,
        show_product_report=source.show_product_report,
        show_doctor_report=source.show_doctor_report,
        show_competitor_report=source.show_competitor_report,
        show_gps_report=source.show_gps_report,
        role_visibility=dict(source.role_visibility) if source.role_visibility else None,
    )
    for section in source.sections:
        cloned_section = VisitTemplateSection(
            section_key=section.section_key,
            label=section.label,
            description=section.description,
            icon=section.icon,
            sort_order=section.sort_order,
            is_enabled=section.is_enabled,
            is_collapsible=section.is_collapsible,
        )
        for field in section.fields:
            cloned_section.fields.append(
                VisitTemplateField(
                    field_key=field.field_key,
                    label=field.label,
                    placeholder=field.placeholder,
                    help_text=field.help_text,
                    field_type=field.field_type,
                    required=field.required,
                    visible=field.visible,
                    readonly=field.readonly,
                    default_value=field.default_value,
                    sort_order=field.sort_order,
                    validation_json=field.validation_json,
                    options_source=field.options_source,
                    options_json=field.options_json,
                )
            )
        clone.sections.append(cloned_section)
    for active_product in source.active_products:
        clone.active_products.append(VisitTemplateActiveProduct(product_id=active_product.product_id))

    db.add(clone)
    await db.flush()
    await audit(db, actor.company_id, actor.id, "visit_template", clone.id, "visit_template.cloned", after={"source_template_id": str(source.id), "name": clone.name}, entity_label=clone.name)
    await db.commit()
    await db.refresh(clone)
    return clone


async def activate_template(db: AsyncSession, actor: User, template_id: uuid.UUID) -> VisitTemplate:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    await _clear_other_defaults(db, actor.company_id, template.id)
    template.is_default = True
    template.is_active = True
    await audit(db, actor.company_id, actor.id, "visit_template", template.id, "visit_template.activated", after={"is_default": True}, entity_label=template.name)
    await db.commit()
    await db.refresh(template)
    return template


async def update_section(db: AsyncSession, actor: User, template_id: uuid.UUID, section_id: uuid.UUID, data: VisitTemplateSectionUpdate) -> VisitTemplateSection:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    section = next((item for item in template.sections if item.id == section_id), None)
    if not section:
        raise HTTPException(404, "Section not found")
    payload = data.model_dump(exclude_unset=True, mode="json")
    before = {"label": section.label, "is_enabled": section.is_enabled, "sort_order": section.sort_order}
    for key, value in payload.items():
        setattr(section, key, value)
    template.version += 1
    await audit(db, actor.company_id, actor.id, "visit_template_section", section.id, "visit_template_section.updated", before=before, after=payload, entity_label=section.label)
    await db.commit()
    await db.refresh(section)
    return section


async def reorder_sections(db: AsyncSession, actor: User, template_id: uuid.UUID, data: ReorderVisitSectionsRequest) -> list[VisitTemplateSection]:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    sections_by_id = {section.id: section for section in template.sections}
    for item in data.sections:
        section = sections_by_id.get(item.section_id)
        if section:
            section.sort_order = item.sort_order
    template.version += 1
    await audit(db, actor.company_id, actor.id, "visit_template_section", None, "visit_template_section.reordered", after=data.model_dump(mode="json"), entity_label=template.name)
    await db.commit()
    await db.refresh(template)
    return sorted(template.sections, key=lambda item: item.sort_order)


async def create_field(db: AsyncSession, actor: User, template_id: uuid.UUID, data: VisitTemplateFieldCreate) -> VisitTemplateField:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    section = next((item for item in template.sections if item.id == data.section_id), None)
    if not section:
        raise HTTPException(404, "Section not found for this template")
    if data.field_key in CORE_VISIT_FIELD_KEYS:
        raise HTTPException(422, f"'{data.field_key}' is a core relational field and cannot be configured")

    payload = data.model_dump(exclude={"section_id"}, mode="json")
    if payload.get("sort_order") is None:
        current_max = await db.scalar(select(func.max(VisitTemplateField.sort_order)).where(VisitTemplateField.section_id == section.id))
        payload["sort_order"] = int(current_max or 0) + 1

    field = VisitTemplateField(section_id=section.id, **payload)
    db.add(field)
    template.version += 1
    await db.flush()
    await audit(db, actor.company_id, actor.id, "visit_template_field", field.id, "visit_template_field.created", after=payload, entity_label=field.label)
    await db.commit()
    await db.refresh(field)
    return field


async def _get_field_and_template(db: AsyncSession, company_id: uuid.UUID, field_id: uuid.UUID) -> tuple[VisitTemplateField, VisitTemplate]:
    field = await db.get(VisitTemplateField, field_id)
    if not field:
        raise HTTPException(404, "Field not found")
    section = await db.get(VisitTemplateSection, field.section_id)
    template = (
        await db.scalar(select(VisitTemplate).where(VisitTemplate.id == section.visit_template_id, VisitTemplate.company_id == company_id, VisitTemplate.is_deleted.is_(False)))
        if section
        else None
    )
    if not section or not template:
        raise HTTPException(404, "Field not found")
    return field, template


async def update_field(db: AsyncSession, actor: User, field_id: uuid.UUID, data: VisitTemplateFieldUpdate) -> VisitTemplateField:
    _assert_admin(actor)
    field, template = await _get_field_and_template(db, actor.company_id, field_id)
    payload = data.model_dump(exclude_unset=True, mode="json")
    if payload.get("field_key") in CORE_VISIT_FIELD_KEYS:
        raise HTTPException(422, f"'{payload['field_key']}' is a core relational field and cannot be configured")
    before = {"label": field.label, "required": field.required, "visible": field.visible}
    for key, value in payload.items():
        setattr(field, key, value)
    template.version += 1
    await audit(db, actor.company_id, actor.id, "visit_template_field", field.id, "visit_template_field.updated", before=before, after=payload, entity_label=field.label)
    await db.commit()
    await db.refresh(field)
    return field


async def delete_field(db: AsyncSession, actor: User, field_id: uuid.UUID) -> None:
    _assert_admin(actor)
    field, template = await _get_field_and_template(db, actor.company_id, field_id)
    label = field.label
    await db.delete(field)
    template.version += 1
    await audit(db, actor.company_id, actor.id, "visit_template_field", field_id, "visit_template_field.deleted", entity_label=label)
    await db.commit()


async def reorder_fields(db: AsyncSession, actor: User, template_id: uuid.UUID, data: ReorderVisitFieldsRequest) -> list[VisitTemplateField]:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    all_fields = {field.id: field for section in template.sections for field in section.fields}
    for item in data.fields:
        field = all_fields.get(item.field_id)
        if field:
            field.sort_order = item.sort_order
    template.version += 1
    await audit(db, actor.company_id, actor.id, "visit_template_field", None, "visit_template_field.reordered", after=data.model_dump(mode="json"), entity_label=template.name)
    await db.commit()
    await db.refresh(template)
    return sorted((field for section in template.sections for field in section.fields), key=lambda item: item.sort_order)


async def set_active_products(db: AsyncSession, actor: User, template_id: uuid.UUID, data: VisitTemplateActiveProductsUpdate) -> list[VisitTemplateActiveProduct]:
    _assert_admin(actor)
    template = await _get_template(db, actor.company_id, template_id)
    requested_ids = set(data.product_ids)
    if requested_ids:
        found_ids = set(
            (await db.scalars(select(Product.id).where(Product.id.in_(requested_ids), Product.company_id == actor.company_id, Product.is_deleted.is_(False)))).all()
        )
        missing = requested_ids - found_ids
        if missing:
            raise HTTPException(404, f"Product(s) not found for this company: {', '.join(str(item) for item in missing)}")

    existing = {row.product_id: row for row in template.active_products}
    for product_id, row in list(existing.items()):
        if product_id not in requested_ids:
            template.active_products.remove(row)
    for product_id in requested_ids:
        if product_id not in existing:
            template.active_products.append(VisitTemplateActiveProduct(product_id=product_id))

    template.version += 1
    await audit(
        db, actor.company_id, actor.id, "visit_template_active_products", template.id, "visit_template_active_products.updated",
        after={"product_ids": [str(item) for item in requested_ids]}, entity_label=template.name,
    )
    await db.commit()
    await db.refresh(template)
    return list(template.active_products)
