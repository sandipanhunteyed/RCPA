from app.api.routers.crud_factory import crud_router
from app.models.master import Speciality
from app.repositories.masters import speciality_repo
from app.schemas.master import NameCreate, NameRead, NameUpdate

router = crud_router("/specialities", "specialities", Speciality, speciality_repo, NameCreate, NameUpdate, NameRead)
