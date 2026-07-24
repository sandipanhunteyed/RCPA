from app.api.routers.crud_factory import crud_router
from app.models.beat import Beat
from app.repositories.beat import beat_repo
from app.schemas.beat import BeatCreate, BeatRead, BeatUpdate
from app.services.beat_service import validate_beat_payload

router = crud_router("/beats", "beats", Beat, beat_repo, BeatCreate, BeatUpdate, BeatRead, extra_validate=validate_beat_payload)
