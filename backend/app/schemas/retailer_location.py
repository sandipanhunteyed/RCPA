from decimal import Decimal

from pydantic import BaseModel, field_validator

from app.services import geo_service


class RetailerLocationUpdateRequest(BaseModel):
    latitude: Decimal
    longitude: Decimal
    location_accuracy_meters: Decimal | None = None
    location_source: str
    reason: str | None = None

    @field_validator("latitude")
    @classmethod
    def _validate_latitude(cls, value: Decimal) -> Decimal:
        geo_service.validate_latitude(value)
        return value

    @field_validator("longitude")
    @classmethod
    def _validate_longitude(cls, value: Decimal) -> Decimal:
        geo_service.validate_longitude(value)
        return value

    @field_validator("location_accuracy_meters")
    @classmethod
    def _validate_accuracy(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        geo_service.validate_accuracy_meters(value)
        return value

    @field_validator("location_source")
    @classmethod
    def _validate_source(cls, value: str) -> str:
        return geo_service.validate_location_source(value)

    @field_validator("reason")
    @classmethod
    def _strip_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None
