from app.api.routers.crud_factory import crud_router
from app.models.master import Product
from app.repositories.masters import product_repo
from app.schemas.master import ProductCreate, ProductRead, ProductUpdate

router = crud_router("/products", "products", Product, product_repo, ProductCreate, ProductUpdate, ProductRead)
