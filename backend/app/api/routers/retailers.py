from app.api.routers.crud_factory import crud_router
from app.models.master import Retailer
from app.repositories.masters import retailer_repo
from app.schemas.master import RetailerCreate, RetailerRead, RetailerUpdate

router = crud_router("/retailers", "retailers", Retailer, retailer_repo, RetailerCreate, RetailerUpdate, RetailerRead)
