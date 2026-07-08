from app.api.routers.crud_factory import crud_router
from app.models.master import Territory
from app.repositories.masters import territory_repo
from app.schemas.master import TerritoryCreate, TerritoryRead, TerritoryUpdate

router = crud_router("/territories", "territories", Territory, territory_repo, TerritoryCreate, TerritoryUpdate, TerritoryRead)
