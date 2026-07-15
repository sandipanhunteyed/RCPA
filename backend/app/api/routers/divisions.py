from app.api.routers.crud_factory import crud_router
from app.models.workforce import Division
from app.repositories.masters import division_repo
from app.schemas.workforce import WorkforceMasterCreate, WorkforceMasterRead, WorkforceMasterUpdate

router = crud_router("/divisions", "divisions", Division, division_repo, WorkforceMasterCreate, WorkforceMasterUpdate, WorkforceMasterRead)
