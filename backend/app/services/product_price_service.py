import uuid
from datetime import date as date_type, timedelta

from fastapi import HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Product
from app.models.product_price import ProductPrice
from app.models.user import User
from app.schemas.product_price import ProductPriceCreate, ProductPriceUpdate
from app.services.audit_service import audit


async def _get_product(db: AsyncSession, company_id: uuid.UUID, product_id: uuid.UUID) -> Product:
    product = await db.scalar(select(Product).where(Product.id == product_id, Product.company_id == company_id, Product.is_deleted.is_(False)))
    if not product:
        raise HTTPException(404, "Product not found")
    return product


async def list_product_prices(db: AsyncSession, actor: User, *, product_id: uuid.UUID | None, page: int, size: int) -> tuple[list[ProductPrice], int]:
    conditions = [ProductPrice.company_id == actor.company_id]
    if product_id:
        conditions.append(ProductPrice.product_id == product_id)
    total = int((await db.scalar(select(func.count()).select_from(ProductPrice).where(*conditions))) or 0)
    rows = list(
        (await db.scalars(select(ProductPrice).where(*conditions).order_by(ProductPrice.effective_from.desc()).offset((page - 1) * size).limit(size))).all()
    )
    return rows, total


async def get_active_price(db: AsyncSession, company_id: uuid.UUID, product_id: uuid.UUID, as_of: date_type | None = None) -> ProductPrice | None:
    """Resolves the single currently-effective price for a product as of a given date
    (default today). This is the read path Retailer Visits/Orders use to auto-fill; it never
    mutates anything, matching Product.current_price's server-side relationship rule."""
    as_of = as_of or date_type.today()
    return await db.scalar(
        select(ProductPrice)
        .where(
            ProductPrice.company_id == company_id,
            ProductPrice.product_id == product_id,
            ProductPrice.is_active.is_(True),
            ProductPrice.effective_from <= as_of,
            (ProductPrice.effective_to.is_(None)) | (ProductPrice.effective_to >= as_of),
        )
        .order_by(ProductPrice.effective_from.desc())
        .limit(1)
    )


async def set_product_price(db: AsyncSession, actor: User, data: ProductPriceCreate, request: Request | None = None) -> ProductPrice:
    """Never mutates an existing price row -- end-dates the current default (if any) and
    inserts the new row as the new default, so full price history is preserved and anything
    that already snapshotted an old price (Retailer Visit rows, Order line items) is
    unaffected by this change."""
    await _get_product(db, actor.company_id, data.product_id)

    current_default = await db.scalar(
        select(ProductPrice).where(ProductPrice.company_id == actor.company_id, ProductPrice.product_id == data.product_id, ProductPrice.is_default.is_(True))
    )
    if current_default:
        if current_default.effective_from >= data.effective_from:
            raise HTTPException(422, "The new price's effective date must be after the current price's effective date")
        current_default.is_default = False
        current_default.effective_to = data.effective_from - timedelta(days=1)
        current_default.updated_by = actor.id

    row = ProductPrice(
        company_id=actor.company_id,
        product_id=data.product_id,
        price_list_name=data.price_list_name,
        mrp=data.mrp,
        ptr=data.ptr,
        pts=data.pts,
        distributor_price=data.distributor_price,
        retailer_price=data.retailer_price,
        tax_percent=data.tax_percent,
        effective_from=data.effective_from,
        effective_to=None,
        is_default=True,
        is_active=data.is_active,
        created_by=actor.id,
        updated_by=actor.id,
    )
    db.add(row)
    await db.flush()
    await audit(
        db, actor.company_id, actor.id, "product_price", row.id, "product_price.created",
        after={"product_id": str(data.product_id), "mrp": str(data.mrp) if data.mrp is not None else None, "ptr": str(data.ptr) if data.ptr is not None else None, "effective_from": str(data.effective_from)},
        request=request,
    )
    await db.commit()
    await db.refresh(row)
    return row


async def update_product_price(
    db: AsyncSession, actor: User, price_id: uuid.UUID, data: ProductPriceUpdate, request: Request | None = None
) -> ProductPrice:
    row = await db.scalar(select(ProductPrice).where(ProductPrice.id == price_id, ProductPrice.company_id == actor.company_id))
    if not row:
        raise HTTPException(404, "Product price not found")
    updates = data.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(row, key, value)
    row.updated_by = actor.id
    await audit(
        db,
        actor.company_id,
        actor.id,
        "product_price",
        row.id,
        "product_price.updated",
        after={
            "mrp": str(row.mrp) if row.mrp is not None else None,
            "ptr": str(row.ptr) if row.ptr is not None else None,
            "pts": str(row.pts) if row.pts is not None else None,
            "effective_from": str(row.effective_from),
        },
        request=request,
    )
    await db.commit()
    await db.refresh(row)
    return row


async def deactivate_product_price(db: AsyncSession, actor: User, price_id: uuid.UUID, request: Request | None = None) -> ProductPrice:
    row = await db.scalar(select(ProductPrice).where(ProductPrice.id == price_id, ProductPrice.company_id == actor.company_id))
    if not row:
        raise HTTPException(404, "Product price not found")
    row.is_active = False
    row.is_default = False
    row.updated_by = actor.id
    await audit(db, actor.company_id, actor.id, "product_price", row.id, "product_price.deactivated", request=request)
    await db.commit()
    await db.refresh(row)
    return row
