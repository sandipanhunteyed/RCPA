from app.api.routers.crud_factory import crud_router
from app.models.user import Role
from app.repositories.masters import role_repo
from app.schemas.master import RoleCreate, RoleRead, RoleUpdate

router = crud_router("/roles", "roles", Role, role_repo, RoleCreate, RoleUpdate, RoleRead)
