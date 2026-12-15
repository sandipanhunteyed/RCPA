import csv
import uuid
from io import StringIO

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.models.product_price import ProductPrice
from app.models.user import User
from app.schemas.common import Page
from app.schemas.product_price import ProductPriceCreate, ProductPriceRead, ProductPriceUpdate
from app.services.product_price_service import (
    deactivate_product_price,
    get_active_price,
    list_product_prices,
    set_product_price,
    update_product_price,
)

router = APIRouter(tags=["product-prices"])


@router.get("/product-prices", response_model=Page)
async def list_product_prices_route(
    product_id: uuid.UUID | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=200),
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Page:
    items, total = await list_product_prices(db, user, product_id=product_id, page=page, size=size)
    return Page(items=[ProductPriceRead.model_validate(item).model_dump(mode="json") for item in items], total=total, page=page, size=size)


@router.get("/product-prices/export.csv")
async def export_product_prices_route(
    product_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> Response:
    """Export only -- bulk import is deliberately not implemented for prices. Safely importing
    prices would need to replicate set_product_price's end-dating/single-active-default
    invariants per CSV row, which deserves its own dedicated design rather than a generic
    CSV-upsert pass."""
    items, _ = await list_product_prices(db, user, product_id=product_id, page=1, size=5000)
    rows = [ProductPriceRead.model_validate(item).model_dump(mode="json") for item in items]
    fieldnames = [
        "product_name", "price_list_name", "mrp", "ptr", "pts", "distributor_price", "retailer_price",
        "tax_percent", "effective_from", "effective_to", "is_default", "is_active",
    ]
    buffer = StringIO()
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response("﻿" + buffer.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": "attachment; filename=product_prices.csv"})


@router.get("/product-prices/current", response_model=ProductPriceRead | None)
async def current_product_price_route(product_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> ProductPrice | None:
    return await get_active_price(db, user.company_id, product_id)


@router.post("/product-prices", response_model=ProductPriceRead)
async def create_product_price_route(
    data: ProductPriceCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("product_prices.manage"))
) -> ProductPrice:
    return await set_product_price(db, user, data, request=request)


@router.patch("/product-prices/{price_id}", response_model=ProductPriceRead)
async def update_product_price_route(
    price_id: uuid.UUID,
    data: ProductPriceUpdate,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("product_prices.manage")),
) -> ProductPrice:
    return await update_product_price(db, user, price_id, data, request=request)


@router.post("/product-prices/{price_id}/deactivate", response_model=ProductPriceRead)
async def deactivate_product_price_route(
    price_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("product_prices.manage"))
) -> ProductPrice:
    return await deactivate_product_price(db, user, price_id, request=request)
