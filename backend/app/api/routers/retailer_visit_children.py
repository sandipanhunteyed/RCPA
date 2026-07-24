import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.models.retailer_visit import RetailerVisit, RetailerVisitCompetitor, RetailerVisitDoctorReference, RetailerVisitPrescription, RetailerVisitProduct
from app.models.user import User
from app.schemas.retailer_visit import (
    RetailerVisitCompetitorCreate,
    RetailerVisitCompetitorRead,
    RetailerVisitCompetitorUpdate,
    RetailerVisitDoctorReferenceCreate,
    RetailerVisitDoctorReferenceRead,
    RetailerVisitDoctorReferenceUpdate,
    RetailerVisitPrescriptionCreate,
    RetailerVisitPrescriptionRead,
    RetailerVisitPrescriptionUpdate,
    RetailerVisitProductCreate,
    RetailerVisitProductRead,
    RetailerVisitProductUpdate,
)
from app.services.audit_service import audit
from app.services.retailer_visit_service import (
    get_editable_visit,
    next_row_order,
    validate_competitor_payload,
    validate_doctor_reference_payload,
    validate_prescription_payload,
    validate_product_payload,
)


def _read(schema: type, item: Any) -> dict[str, Any]:
    return schema.model_validate(item).model_dump(mode="json")


def visit_child_router(
    *,
    segment: str,
    tag: str,
    child_model: type,
    create_schema: type,
    update_schema: type,
    read_schema: type,
    validate_payload: Callable[[AsyncSession, User, RetailerVisit, dict[str, Any]], Awaitable[None]] | None = None,
) -> APIRouter:
    """Small reusable parent-scoped nested CRUD factory for RetailerVisit children.
    Deliberately separate from crud_router (app/api/routers/crud_factory.py): child rows have
    no company_id/is_active/is_deleted of their own, no bulk-import/merge, and their write
    access is governed by visit ownership + lifecycle status rather than admin-only RBAC."""
    router = APIRouter(tags=[tag])
    base_path = f"/retailer-visits/{{visit_id}}/{segment}"
    row_path = f"{base_path}/{{row_id}}"

    @router.post(base_path, response_model=read_schema)
    async def create_child(
        visit_id: uuid.UUID,
        data: create_schema,  # type: ignore[valid-type]
        request: Request,
        db: AsyncSession = Depends(db_session),
        user: User = Depends(current_user),
    ) -> Any:
        visit = await get_editable_visit(db, user, visit_id)
        payload = data.model_dump()
        audit_payload = data.model_dump(mode="json")
        if validate_payload:
            await validate_payload(db, user, visit, payload)
        if payload.get("row_order") is None:
            payload["row_order"] = await next_row_order(db, child_model, visit.id)
        item = child_model(retailer_visit_id=visit.id, **payload)
        db.add(item)
        await db.flush()
        await audit(db, user.company_id, user.id, tag, item.id, f"{tag}.created", after=audit_payload, request=request, entity_label=visit.visit_reference)
        await db.commit()
        await db.refresh(item)
        return item

    @router.patch(row_path, response_model=read_schema)
    async def update_child(
        visit_id: uuid.UUID,
        row_id: uuid.UUID,
        data: update_schema,  # type: ignore[valid-type]
        request: Request,
        db: AsyncSession = Depends(db_session),
        user: User = Depends(current_user),
    ) -> Any:
        visit = await get_editable_visit(db, user, visit_id)
        item = await db.get(child_model, row_id)
        if not item or item.retailer_visit_id != visit.id:
            raise HTTPException(404, "Record not found")
        payload = data.model_dump(exclude_unset=True)
        audit_payload = data.model_dump(exclude_unset=True, mode="json")
        before = _read(read_schema, item)
        merged = {**before, **audit_payload}
        if validate_payload:
            await validate_payload(db, user, visit, merged)
        for key, value in payload.items():
            setattr(item, key, value)
        await audit(db, user.company_id, user.id, tag, item.id, f"{tag}.updated", before=before, after=audit_payload, request=request, entity_label=visit.visit_reference)
        await db.commit()
        await db.refresh(item)
        return item

    @router.delete(row_path)
    async def delete_child(
        visit_id: uuid.UUID,
        row_id: uuid.UUID,
        request: Request,
        db: AsyncSession = Depends(db_session),
        user: User = Depends(current_user),
    ) -> dict[str, bool]:
        visit = await get_editable_visit(db, user, visit_id)
        item = await db.get(child_model, row_id)
        if not item or item.retailer_visit_id != visit.id:
            raise HTTPException(404, "Record not found")
        before = _read(read_schema, item)
        await db.delete(item)
        await audit(db, user.company_id, user.id, tag, row_id, f"{tag}.deleted", before=before, request=request, entity_label=visit.visit_reference)
        await db.commit()
        return {"ok": True}

    return router


products_router = visit_child_router(
    segment="products",
    tag="retailer_visit_product",
    child_model=RetailerVisitProduct,
    create_schema=RetailerVisitProductCreate,
    update_schema=RetailerVisitProductUpdate,
    read_schema=RetailerVisitProductRead,
    validate_payload=validate_product_payload,
)

competitors_router = visit_child_router(
    segment="competitors",
    tag="retailer_visit_competitor",
    child_model=RetailerVisitCompetitor,
    create_schema=RetailerVisitCompetitorCreate,
    update_schema=RetailerVisitCompetitorUpdate,
    read_schema=RetailerVisitCompetitorRead,
    validate_payload=validate_competitor_payload,
)

doctor_references_router = visit_child_router(
    segment="doctor-references",
    tag="retailer_visit_doctor_reference",
    child_model=RetailerVisitDoctorReference,
    create_schema=RetailerVisitDoctorReferenceCreate,
    update_schema=RetailerVisitDoctorReferenceUpdate,
    read_schema=RetailerVisitDoctorReferenceRead,
    validate_payload=validate_doctor_reference_payload,
)

prescriptions_router = visit_child_router(
    segment="prescriptions",
    tag="retailer_visit_prescription",
    child_model=RetailerVisitPrescription,
    create_schema=RetailerVisitPrescriptionCreate,
    update_schema=RetailerVisitPrescriptionUpdate,
    read_schema=RetailerVisitPrescriptionRead,
    validate_payload=validate_prescription_payload,
)
