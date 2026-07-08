from app.api.routers.crud_factory import crud_router
from app.models.master import Hospital
from app.repositories.masters import hospital_repo
from app.schemas.master import HospitalCreate, HospitalRead, HospitalUpdate

router = crud_router("/hospitals", "hospitals", Hospital, hospital_repo, HospitalCreate, HospitalUpdate, HospitalRead)
