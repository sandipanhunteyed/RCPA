import uuid
from datetime import date, datetime, time
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.doctor_practice import PracticeLocationType, ScheduleFrequency
from app.schemas.common import BaseRead
from app.services import geo_service
from app.services.master_csv_service import normalize_pincode


class DoctorPracticeScheduleBase(BaseModel):
    practice_location_id: uuid.UUID
    day_of_week: int = Field(ge=0, le=6, description="0=Monday ... 6=Sunday")
    start_time: time
    end_time: time
    valid_from: date | None = None
    valid_to: date | None = None
    frequency: ScheduleFrequency = ScheduleFrequency.WEEKLY
    appointment_notes: str | None = None

    @field_validator("appointment_notes")
    @classmethod
    def _strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @model_validator(mode="after")
    def _validate_ranges(self) -> "DoctorPracticeScheduleBase":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        if self.valid_from and self.valid_to and self.valid_to < self.valid_from:
            raise ValueError("valid_to cannot be before valid_from")
        return self


class DoctorPracticeScheduleCreate(DoctorPracticeScheduleBase):
    is_active: bool = True


class DoctorPracticeScheduleUpdate(BaseModel):
    practice_location_id: uuid.UUID | None = None
    day_of_week: int | None = Field(default=None, ge=0, le=6)
    start_time: time | None = None
    end_time: time | None = None
    valid_from: date | None = None
    valid_to: date | None = None
    frequency: ScheduleFrequency | None = None
    appointment_notes: str | None = None
    is_active: bool | None = None

    @field_validator("appointment_notes")
    @classmethod
    def _strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @model_validator(mode="after")
    def _validate_ranges(self) -> "DoctorPracticeScheduleUpdate":
        if self.start_time is not None and self.end_time is not None and self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        if self.valid_from and self.valid_to and self.valid_to < self.valid_from:
            raise ValueError("valid_to cannot be before valid_from")
        return self


class DoctorPracticeScheduleRead(BaseRead):
    company_id: uuid.UUID
    practice_location_id: uuid.UUID
    day_of_week: int
    start_time: time
    end_time: time
    valid_from: date | None = None
    valid_to: date | None = None
    frequency: str
    appointment_notes: str | None = None


class DoctorPracticeLocationBase(BaseModel):
    doctor_id: uuid.UUID
    location_type: PracticeLocationType = PracticeLocationType.CLINIC
    hospital_id: uuid.UUID | None = None
    retailer_id: uuid.UUID | None = None
    clinic_name: str | None = Field(default=None, max_length=180)
    address: str | None = None
    territory_id: uuid.UUID | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)
    city: str | None = None
    district: str | None = None
    state: str | None = None
    contact_number: str | None = None
    appointment_required: bool = False
    consultation_fee: Decimal | None = None
    # GPS foundation -- optional on both create and update; see geo_service for validation and
    # doctor_practice_service for how location_captured_at/by and verification status derive
    # from these instead of being client-settable directly.
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    location_accuracy_meters: Decimal | None = None
    location_source: str | None = None
    location_verification_status: str | None = None
    geofence_radius_meters: Decimal | None = None

    @field_validator("clinic_name", "contact_number", "city", "district", "state")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("pincode")
    @classmethod
    def _pincode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_pincode(value)

    @field_validator("consultation_fee")
    @classmethod
    def _fee_non_negative(cls, value: Decimal | None) -> Decimal | None:
        if value is not None and value < 0:
            raise ValueError("Consultation fee cannot be negative")
        return value

    @field_validator("latitude")
    @classmethod
    def _latitude(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        return Decimal(str(geo_service.validate_latitude(value)))

    @field_validator("longitude")
    @classmethod
    def _longitude(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        return Decimal(str(geo_service.validate_longitude(value)))

    @field_validator("location_accuracy_meters", "geofence_radius_meters")
    @classmethod
    def _non_negative_meters(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        if value < 0:
            raise ValueError("Value must be greater than or equal to 0")
        return value

    @field_validator("location_source")
    @classmethod
    def _location_source(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return geo_service.validate_location_source(value)

    @field_validator("location_verification_status")
    @classmethod
    def _verification_status(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return geo_service.validate_verification_status(value)

    @model_validator(mode="after")
    def _location_reference_required(self) -> "DoctorPracticeLocationBase":
        if self.location_type == PracticeLocationType.HOSPITAL and not self.hospital_id:
            raise ValueError("hospital_id is required when location_type is hospital")
        if self.location_type == PracticeLocationType.RETAILER_CHAMBER and not self.retailer_id:
            raise ValueError("retailer_id is required when location_type is retailer_chamber")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must be provided together")
        return self


class DoctorPracticeLocationCreate(DoctorPracticeLocationBase):
    is_active: bool = True


class DoctorPracticeLocationUpdate(BaseModel):
    doctor_id: uuid.UUID | None = None
    location_type: PracticeLocationType | None = None
    hospital_id: uuid.UUID | None = None
    retailer_id: uuid.UUID | None = None
    clinic_name: str | None = Field(default=None, max_length=180)
    address: str | None = None
    territory_id: uuid.UUID | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)
    city: str | None = None
    district: str | None = None
    state: str | None = None
    contact_number: str | None = None
    appointment_required: bool | None = None
    consultation_fee: Decimal | None = None
    is_active: bool | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    location_accuracy_meters: Decimal | None = None
    location_source: str | None = None
    location_verification_status: str | None = None
    geofence_radius_meters: Decimal | None = None

    @field_validator("clinic_name", "contact_number", "city", "district", "state")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("pincode")
    @classmethod
    def _pincode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_pincode(value)

    @field_validator("consultation_fee")
    @classmethod
    def _fee_non_negative(cls, value: Decimal | None) -> Decimal | None:
        if value is not None and value < 0:
            raise ValueError("Consultation fee cannot be negative")
        return value

    @field_validator("latitude")
    @classmethod
    def _latitude(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        return Decimal(str(geo_service.validate_latitude(value)))

    @field_validator("longitude")
    @classmethod
    def _longitude(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        return Decimal(str(geo_service.validate_longitude(value)))

    @field_validator("location_accuracy_meters", "geofence_radius_meters")
    @classmethod
    def _non_negative_meters(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        if value < 0:
            raise ValueError("Value must be greater than or equal to 0")
        return value

    @field_validator("location_source")
    @classmethod
    def _location_source(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return geo_service.validate_location_source(value)

    @field_validator("location_verification_status")
    @classmethod
    def _verification_status(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return geo_service.validate_verification_status(value)


class DoctorPracticeLocationRead(BaseRead):
    company_id: uuid.UUID
    doctor_id: uuid.UUID
    location_type: str
    hospital_id: uuid.UUID | None = None
    retailer_id: uuid.UUID | None = None
    clinic_name: str | None = None
    address: str | None = None
    territory_id: uuid.UUID | None = None
    pincode: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    contact_number: str | None = None
    appointment_required: bool
    consultation_fee: Decimal | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    location_accuracy_meters: Decimal | None = None
    location_source: str | None = None
    location_captured_at: datetime | None = None
    location_captured_by: uuid.UUID | None = None
    location_verification_status: str | None = None
    location_reviewed_by: uuid.UUID | None = None
    location_reviewed_at: datetime | None = None
    location_review_notes: str | None = None
    geofence_radius_meters: Decimal | None = None
    schedules: list[DoctorPracticeScheduleRead] = []


class DoctorGeotagReviewRequest(BaseModel):
    notes: str | None = None


class DoctorGeotagQueueItem(BaseModel):
    id: uuid.UUID
    doctor_id: uuid.UUID
    doctor_name: str
    clinic_name: str | None = None
    location_type: str
    address: str | None = None
    city: str | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    location_accuracy_meters: Decimal | None = None
    location_verification_status: str | None = None
    location_captured_at: datetime | None = None
    location_review_notes: str | None = None
