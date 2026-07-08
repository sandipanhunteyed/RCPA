from app.api.routers.crud_factory import crud_router
from app.models.master import Doctor
from app.repositories.masters import doctor_repo
from app.schemas.master import DoctorCreate, DoctorRead, DoctorUpdate

router = crud_router("/doctors", "doctors", Doctor, doctor_repo, DoctorCreate, DoctorUpdate, DoctorRead)
