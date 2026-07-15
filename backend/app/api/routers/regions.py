from app.api.routers.crud_factory import crud_router
from app.models.workforce import Region
from app.repositories.masters import region_repo
from app.schemas.workforce import WorkforceMasterCreate, WorkforceMasterRead, WorkforceMasterUpdate

router = crud_router("/regions", "regions", Region, region_repo, WorkforceMasterCreate, WorkforceMasterUpdate, WorkforceMasterRead)
