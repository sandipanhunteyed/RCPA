from app.api.routers.crud_factory import crud_router
from app.models.workforce import Designation
from app.repositories.masters import designation_repo
from app.schemas.workforce import WorkforceMasterCreate, WorkforceMasterRead, WorkforceMasterUpdate

router = crud_router("/designations", "designations", Designation, designation_repo, WorkforceMasterCreate, WorkforceMasterUpdate, WorkforceMasterRead)
