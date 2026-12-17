import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import BaseRead, ORMModel
from app.services.master_csv_service import normalize_indian_phone, normalize_pincode


class ProductCreate(BaseModel):
    name: str
    sku: str | None = None
    brand: str | None = None
    category: str | None = None
    pack: str | None = None
    strength: str | None = None
    description: str | None = None
    manufacturer_id: uuid.UUID | None = None
    product_group: str | None = None
    composition: str | None = None
    dosage_form: str | None = None
    unit_of_measure: str | None = None
    hsn_code: str | None = None
    launch_date: date | None = None
    marketing_status: str | None = None
    image_url: str | None = None
    is_active: bool = True


class ProductUpdate(BaseModel):
    name: str | None = None
    sku: str | None = None
    brand: str | None = None
    category: str | None = None
    pack: str | None = None
    strength: str | None = None
    description: str | None = None
    manufacturer_id: uuid.UUID | None = None
    product_group: str | None = None
    composition: str | None = None
    dosage_form: str | None = None
    unit_of_measure: str | None = None
    hsn_code: str | None = None
    launch_date: date | None = None
    marketing_status: str | None = None
    image_url: str | None = None
    is_active: bool | None = None


class ProductRead(BaseRead):
    company_id: uuid.UUID
    name: str
    sku: str | None = None
    brand: str | None = None
    category: str | None = None
    pack: str | None = None
    strength: str | None = None
    description: str | None = None
    manufacturer_id: uuid.UUID | None = None
    manufacturer_name: str | None = None
    product_group: str | None = None
    composition: str | None = None
    dosage_form: str | None = None
    unit_of_measure: str | None = None
    hsn_code: str | None = None
    launch_date: date | None = None
    marketing_status: str | None = None
    image_url: str | None = None
    current_mrp: Decimal | None = None
    current_ptr: Decimal | None = None
    current_pts: Decimal | None = None
    current_price_effective_from: date | None = None


class TerritoryBase(BaseModel):
    name: str | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)
    area: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    region: str | None = None
    zone: str | None = None
    zone_id: uuid.UUID | None = None
    region_id: uuid.UUID | None = None
    beat: str | None = None

    @field_validator("pincode")
    @classmethod
    def validate_pincode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_pincode(value)


class TerritoryCreate(TerritoryBase):
    name: str
    is_active: bool = True


class TerritoryUpdate(TerritoryBase):
    is_active: bool | None = None


class TerritoryRead(BaseRead):
    company_id: uuid.UUID
    name: str
    pincode: str | None = None
    area: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    region: str | None = None
    zone: str | None = None
    zone_id: uuid.UUID | None = None
    region_id: uuid.UUID | None = None
    beat: str | None = None


class TerritoryPincodeOption(BaseModel):
    pincode: str
    area: str
    city: str | None = None
    district: str | None = None
    state: str | None = None
    region: str | None = None
    zone: str | None = None


class TerritoryPincodeLookup(TerritoryPincodeOption):
    options: list[TerritoryPincodeOption] = Field(default_factory=list)


class DegreeCreate(BaseModel):
    name: str
    code: str | None = None
    description: str | None = None
    short_name: str | None = None
    is_active: bool = True


class DegreeUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    short_name: str | None = None
    is_active: bool | None = None


class DegreeRead(BaseRead):
    company_id: uuid.UUID
    name: str
    code: str | None = None
    description: str | None = None
    short_name: str | None = None


class SpecialityCreate(BaseModel):
    name: str
    code: str | None = None
    description: str | None = None
    is_active: bool = True


class SpecialityUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    is_active: bool | None = None


class SpecialityRead(BaseRead):
    company_id: uuid.UUID
    name: str
    code: str | None = None
    description: str | None = None


class RetailerCreate(BaseModel):
    name: str
    retailer_code: str | None = None
    retailer_type: str | None = None
    contact_person: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)
    gst: str | None = None
    drug_license: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    beat_id: uuid.UUID | None = None
    # Per-retailer arrival-geofence override (Location Intelligence). NULL falls back to the
    # company default -- unlike latitude/longitude, this is a plain config value and doesn't
    # go through the Retailer Location Update approval workflow.
    geofence_radius_meters: Decimal | None = None
    is_active: bool = True

    @field_validator("geofence_radius_meters")
    @classmethod
    def validate_geofence_radius(cls, value: Decimal | None) -> Decimal | None:
        if value is not None and value < 0:
            raise ValueError("geofence_radius_meters must be greater than or equal to 0")
        return value

    @field_validator("retailer_code", "gst", "drug_license")
    @classmethod
    def normalize_text_codes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_indian_phone(value)

    @field_validator("pincode")
    @classmethod
    def validate_pincode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_pincode(value)


class RetailerUpdate(BaseModel):
    name: str | None = None
    retailer_code: str | None = None
    retailer_type: str | None = None
    contact_person: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)
    gst: str | None = None
    drug_license: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    beat_id: uuid.UUID | None = None
    geofence_radius_meters: Decimal | None = None
    is_active: bool | None = None

    @field_validator("geofence_radius_meters")
    @classmethod
    def validate_geofence_radius(cls, value: Decimal | None) -> Decimal | None:
        if value is not None and value < 0:
            raise ValueError("geofence_radius_meters must be greater than or equal to 0")
        return value

    @field_validator("retailer_code", "gst", "drug_license")
    @classmethod
    def normalize_text_codes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_indian_phone(value)

    @field_validator("pincode")
    @classmethod
    def validate_pincode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_pincode(value)


class RetailerRead(BaseRead):
    company_id: uuid.UUID
    name: str
    retailer_code: str | None = None
    retailer_type: str | None = None
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None
    pincode: str | None = None
    gst: str | None = None
    drug_license: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    beat_id: uuid.UUID | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    location_accuracy_meters: Decimal | None = None
    location_source: str | None = None
    location_captured_at: datetime | None = None
    location_captured_by: uuid.UUID | None = None
    location_verification_status: str | None = None
    geofence_radius_meters: Decimal | None = None


class CompetitorCreate(BaseModel):
    name: str
    competitor_code: str | None = None
    company_master_id: uuid.UUID | None = None
    brand: str | None = None
    product_id: uuid.UUID | None = None
    pack: str | None = None
    strength: str | None = None
    category: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    is_active: bool = True

    @field_validator("competitor_code")
    @classmethod
    def normalize_competitor_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("mrp", "ptr", "pts")
    @classmethod
    def validate_prices(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        if value < 0:
            raise ValueError("Price fields cannot be negative")
        return value


class CompetitorUpdate(BaseModel):
    name: str | None = None
    competitor_code: str | None = None
    company_master_id: uuid.UUID | None = None
    brand: str | None = None
    product_id: uuid.UUID | None = None
    pack: str | None = None
    strength: str | None = None
    category: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None
    is_active: bool | None = None

    @field_validator("competitor_code")
    @classmethod
    def normalize_competitor_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("mrp", "ptr", "pts")
    @classmethod
    def validate_prices(cls, value: Decimal | None) -> Decimal | None:
        if value is None:
            return None
        if value < 0:
            raise ValueError("Price fields cannot be negative")
        return value


class CompetitorRead(BaseRead):
    company_id: uuid.UUID
    name: str
    competitor_code: str | None = None
    company_master_id: uuid.UUID | None = None
    brand: str | None = None
    product_id: uuid.UUID | None = None
    pack: str | None = None
    strength: str | None = None
    category: str | None = None
    mrp: Decimal | None = None
    ptr: Decimal | None = None
    pts: Decimal | None = None


class HospitalCreate(BaseModel):
    name: str
    hospital_code: str | None = None
    hospital_type: str | None = None
    ownership: str | None = None
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    address: str | None = None
    phone: str | None = None
    alternate_phone: str | None = None
    email: EmailStr | None = None
    departments: str | None = None
    is_active: bool = True

    @field_validator("hospital_code")
    @classmethod
    def normalize_hospital_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("phone", "alternate_phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_indian_phone(value)


class HospitalUpdate(BaseModel):
    name: str | None = None
    hospital_code: str | None = None
    hospital_type: str | None = None
    ownership: str | None = None
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    address: str | None = None
    phone: str | None = None
    alternate_phone: str | None = None
    email: EmailStr | None = None
    departments: str | None = None
    is_active: bool | None = None

    @field_validator("hospital_code")
    @classmethod
    def normalize_hospital_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip()
        return text or None

    @field_validator("phone", "alternate_phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_indian_phone(value)


class HospitalRead(BaseRead):
    company_id: uuid.UUID
    name: str
    hospital_code: str | None = None
    hospital_type: str | None = None
    ownership: str | None = None
    territory_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    address: str | None = None
    phone: str | None = None
    alternate_phone: str | None = None
    email: str | None = None
    departments: str | None = None


class DoctorBase(BaseModel):
    doctor_code: str | None = None
    name: str | None = None
    doctor_category: str = "core"
    speciality_id: uuid.UUID | None = None
    degree_id: uuid.UUID | None = None
    hospital_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    phone: str | None = None
    alternate_phone: str | None = None
    email: EmailStr | None = None
    registration_number: str | None = None
    clinic: str | None = None
    address: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)

    @field_validator("doctor_code")
    @classmethod
    def normalize_doctor_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        text = value.strip().upper()
        return text or None

    @field_validator("phone", "alternate_phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_indian_phone(value)

    @field_validator("pincode")
    @classmethod
    def validate_pincode(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        return normalize_pincode(value)


class DoctorCreate(DoctorBase):
    name: str
    is_active: bool = True


class DoctorUpdate(DoctorBase):
    name: str | None = None
    doctor_category: str | None = None
    is_active: bool | None = None


class DoctorRead(BaseRead):
    company_id: uuid.UUID
    doctor_code: str
    name: str
    doctor_category: str = "core"
    speciality_id: uuid.UUID | None = None
    degree_id: uuid.UUID | None = None
    hospital_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    phone: str | None = None
    alternate_phone: str | None = None
    email: str | None = None
    registration_number: str | None = None
    clinic: str | None = None
    address: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    pincode: str | None = None


class RoleCreate(BaseModel):
    name: str
    code: str = "field_staff"
    description: str | None = None
    permission_codes: list[str] = []
    is_active: bool = True


class RoleUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    is_active: bool | None = None


class RoleRead(BaseRead):
    company_id: uuid.UUID | None = None
    name: str
    code: str
    description: str | None = None
    users_count: int = 0
    permission_codes: list[str] = []


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=6)
    role_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    zone_id: uuid.UUID | None = None
    region_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    designation_id: uuid.UUID | None = None
    employee_code: str | None = None
    assignment_effective_from: date | None = None
    manager_id: uuid.UUID | None = None
    phone: str | None = None
    is_active: bool = True


class UserUpdate(BaseModel):
    name: str | None = None
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=6)
    role_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    zone_id: uuid.UUID | None = None
    region_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    designation_id: uuid.UUID | None = None
    employee_code: str | None = None
    assignment_effective_from: date | None = None
    manager_id: uuid.UUID | None = None
    phone: str | None = None
    permission_overrides: dict | None = None
    is_active: bool | None = None


class UserRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    name: str
    email: str
    phone: str | None = None
    role_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    zone_id: uuid.UUID | None = None
    region_id: uuid.UUID | None = None
    beat_id: uuid.UUID | None = None
    designation_id: uuid.UUID | None = None
    employee_code: str | None = None
    assignment_effective_from: date | None = None
    manager_id: uuid.UUID | None = None
    permission_overrides: dict = {}
    is_active: bool
