import uuid
from typing import Literal

from pydantic import BaseModel, field_validator

from app.services import geo_service


class GeofenceValidateRequest(BaseModel):
    entity_type: Literal["retailer", "doctor_practice_location"]
    entity_id: uuid.UUID
    latitude: float
    longitude: float
    accuracy_meters: float
    permission_state: str

    @field_validator("latitude")
    @classmethod
    def _latitude(cls, value: float) -> float:
        return geo_service.validate_latitude(value)

    @field_validator("longitude")
    @classmethod
    def _longitude(cls, value: float) -> float:
        return geo_service.validate_longitude(value)

    @field_validator("accuracy_meters")
    @classmethod
    def _accuracy(cls, value: float) -> float:
        return geo_service.validate_accuracy_meters(value)

    @field_validator("permission_state")
    @classmethod
    def _permission_state(cls, value: str) -> str:
        return geo_service.validate_permission_state(value)


class GeofenceValidateResponse(BaseModel):
    entity_type: Literal["retailer", "doctor_practice_location"]
    entity_id: uuid.UUID
    distance_meters: float
    allowed_radius_meters: float
    inside_geofence: bool
    accuracy_acceptable: bool
    can_check_in: bool
    warning: str | None = None
