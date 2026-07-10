import uuid
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import BaseRead, ORMModel
from app.services.master_csv_service import normalize_indian_phone, normalize_pincode


class ProductCreate(BaseModel):
    name: str
    sku: str | None = None
    description: str | None = None
    is_active: bool = True


class ProductUpdate(BaseModel):
    name: str | None = None
    sku: str | None = None
    description: str | None = None
    is_active: bool | None = None


class ProductRead(BaseRead):
    company_id: uuid.UUID
    name: str
    sku: str | None = None
    description: str | None = None


class TerritoryBase(BaseModel):
    name: str | None = None
    pincode: str | None = Field(default=None, min_length=6, max_length=6)
    area: str | None = None
    city: str | None = None
    district: str | None = None
    state: str | None = None
    region: str | None = None
    zone: str | None = None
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


class NameCreate(BaseModel):
    name: str
    is_active: bool = True


class NameUpdate(BaseModel):
    name: str | None = None
    is_active: bool | None = None


class NameRead(BaseRead):
    company_id: uuid.UUID
    name: str


class RetailerCreate(BaseModel):
    name: str
    phone: str | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None
    is_active: bool = True


class RetailerUpdate(BaseModel):
    name: str | None = None
    phone: str | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None
    is_active: bool | None = None


class RetailerRead(BaseRead):
    company_id: uuid.UUID
    name: str
    phone: str | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None


class CompetitorCreate(BaseModel):
    name: str
    product_id: uuid.UUID | None = None
    mrp: Decimal | None = None
    is_active: bool = True


class CompetitorUpdate(BaseModel):
    name: str | None = None
    product_id: uuid.UUID | None = None
    mrp: Decimal | None = None
    is_active: bool | None = None


class CompetitorRead(BaseRead):
    company_id: uuid.UUID
    name: str
    product_id: uuid.UUID | None = None
    mrp: Decimal | None = None


class HospitalCreate(BaseModel):
    name: str
    territory_id: uuid.UUID | None = None
    address: str | None = None
    is_active: bool = True


class HospitalUpdate(BaseModel):
    name: str | None = None
    territory_id: uuid.UUID | None = None
    address: str | None = None
    is_active: bool | None = None


class HospitalRead(BaseRead):
    company_id: uuid.UUID
    name: str
    territory_id: uuid.UUID | None = None
    address: str | None = None


class DoctorBase(BaseModel):
    doctor_code: str | None = None
    name: str | None = None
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
    is_active: bool | None = None


class DoctorRead(BaseRead):
    company_id: uuid.UUID
    doctor_code: str
    name: str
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
    code: str
    description: str | None = None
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


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str = Field(min_length=6)
    role_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    manager_id: uuid.UUID | None = None
    phone: str | None = None
    is_active: bool = True


class UserUpdate(BaseModel):
    name: str | None = None
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=6)
    role_id: uuid.UUID | None = None
    territory_id: uuid.UUID | None = None
    manager_id: uuid.UUID | None = None
    phone: str | None = None
    is_active: bool | None = None


class UserRead(ORMModel):
    id: uuid.UUID
    company_id: uuid.UUID
    name: str
    email: str
    phone: str | None = None
    role_id: uuid.UUID
    territory_id: uuid.UUID | None = None
    manager_id: uuid.UUID | None = None
    is_active: bool
