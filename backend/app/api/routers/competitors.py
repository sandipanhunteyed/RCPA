from app.api.routers.crud_factory import crud_router
from app.models.master import Competitor
from app.repositories.masters import competitor_repo
from app.schemas.master import CompetitorCreate, CompetitorRead, CompetitorUpdate

router = crud_router("/competitors", "competitors", Competitor, competitor_repo, CompetitorCreate, CompetitorUpdate, CompetitorRead)
