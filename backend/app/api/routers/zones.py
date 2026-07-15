from app.api.routers.crud_factory import crud_router
from app.models.workforce import Zone
from app.repositories.masters import zone_repo
from app.schemas.workforce import WorkforceMasterCreate, WorkforceMasterRead, WorkforceMasterUpdate

router = crud_router("/zones", "zones", Zone, zone_repo, WorkforceMasterCreate, WorkforceMasterUpdate, WorkforceMasterRead)
