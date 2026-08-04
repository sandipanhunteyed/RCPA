from app.api.routers.crud_factory import crud_router
from app.models.master import Degree
from app.repositories.masters import degree_repo
from app.schemas.master import DegreeCreate, DegreeRead, DegreeUpdate

router = crud_router("/degrees", "degrees", Degree, degree_repo, DegreeCreate, DegreeUpdate, DegreeRead)
