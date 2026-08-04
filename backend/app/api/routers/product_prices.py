import uuid

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.models.product_price import ProductPrice
from app.models.user import User
from app.schemas.common import Page
from app.schemas.product_price import ProductPriceCreate, ProductPriceRead
from app.services.product_price_service import deactivate_product_price, get_active_price, list_product_prices, set_product_price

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


@router.get("/product-prices/current", response_model=ProductPriceRead | None)
async def current_product_price_route(product_id: uuid.UUID, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> ProductPrice | None:
    return await get_active_price(db, user.company_id, product_id)


@router.post("/product-prices", response_model=ProductPriceRead)
async def create_product_price_route(
    data: ProductPriceCreate, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("product_prices.manage"))
) -> ProductPrice:
    return await set_product_price(db, user, data, request=request)


@router.post("/product-prices/{price_id}/deactivate", response_model=ProductPriceRead)
async def deactivate_product_price_route(
    price_id: uuid.UUID, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(require_permissions("product_prices.manage"))
) -> ProductPrice:
    return await deactivate_product_price(db, user, price_id, request=request)
