import csv
import hashlib
from datetime import timedelta
from io import StringIO
from typing import Any

import jwt
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import ALGORITHM, utcnow
from app.models.beat import Beat
from app.models.doctor_practice import DoctorPracticeLocation
from app.models.leave import Holiday
from app.models.master import Competitor, Degree, Doctor, Hospital, Product, Retailer, Speciality, Territory
from app.models.user import Company, Role, User
from app.services.master_csv_service import import_metadata_payload, normalize_pincode
from app.services.master_upsert_service import normalize_name


class ImportValidationError(Exception):
    pass


def normalize_headers(row: dict[str, Any]) -> dict[str, str]:
    normalized: dict[str, str] = {}
    for key, value in row.items():
        if key is None:
            continue
        normalized[key.strip().lower()] = "" if value is None else str(value).strip()
    return normalized


def load_csv_rows(content: str) -> tuple[list[str], list[dict[str, str]]]:
    reader = csv.DictReader(StringIO(content))
    headers = [str(header).strip() for header in (reader.fieldnames or []) if header]
    rows = [normalize_headers(row) for row in reader]
    return headers, rows


def validate_headers(master_key: str, headers: list[str]) -> list[dict[str, Any]]:
    metadata = import_metadata_payload(master_key)
    accepted = {header.lower() for header in metadata["accepted_headers"]}
    accepted.update(header.lower() for header in metadata.get("compatibility_headers", []))
    required = {header.lower() for header in metadata["required_headers"]}
    provided = {header.lower() for header in headers}
    errors: list[dict[str, Any]] = []
    missing = sorted(required - provided)
    unknown = sorted(provided - accepted)
    for header in missing:
        errors.append({"row": 1, "field": header, "message": f"Missing required header: {header}"})
    for header in unknown:
        errors.append({"row": 1, "field": header, "message": f"Unknown header: {header}"})
    return errors


async def resolve_import_relations(db: AsyncSession, user: User, model: type, payload: dict[str, Any], row: dict[str, str]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    errors: list[dict[str, Any]] = []

    async def resolve_single(field: str, value: str | None, lookup_model: type, attr_name: str, code_attr: str | None = "code") -> Any | None:
        if not value:
            return None
        filters = []
        if hasattr(lookup_model, "company_id"):
            filters.extend([lookup_model.company_id == user.company_id, lookup_model.is_deleted.is_(False)])
        else:
            filters.append(lookup_model.is_deleted.is_(False))
        clauses = []
        if code_attr and hasattr(lookup_model, code_attr):
            clauses.append(getattr(lookup_model, code_attr).ilike(value.strip()))
        if hasattr(lookup_model, attr_name):
            clauses.append(getattr(lookup_model, attr_name).ilike(value.strip()))
        rows = list((await db.scalars(select(lookup_model).where(*filters, or_(*clauses)))).all()) if clauses else []
        if not rows:
            errors.append({"field": field, "message": f"Could not resolve {field} value '{value}'"})
            return None
        exact = [item for item in rows if normalize_name(str(getattr(item, attr_name, ""))) == normalize_name(value)]
        if len(exact) == 1:
            return exact[0]
        if len(rows) == 1:
            return rows[0]
        errors.append({"field": field, "message": f"Ambiguous {field} value '{value}'"})
        return None

    territory_value = row.get("territory_code") or row.get("territory") or row.get("territory_id") or row.get("area")
    if model is Territory:
        payload.setdefault("name", payload.get("name") or row.get("territory_name") or row.get("territory") or row.get("area"))
        if row.get("pincode"):
            payload["pincode"] = normalize_pincode(row.get("pincode"))
        from app.models.user import Region, Zone
        if row.get("zone_code") or row.get("zone"):
            resolved_zone = await resolve_single("zone", row.get("zone_code") or row.get("zone"), Zone, "name", "code")
            if resolved_zone is not None:
                payload["zone_id"] = resolved_zone.id
        if row.get("region_code") or row.get("region"):
            resolved_region = await resolve_single("region", row.get("region_code") or row.get("region"), Region, "name", "code")
            if resolved_region is not None:
                payload["region_id"] = resolved_region.id
    elif model in {Retailer, Hospital, Doctor, Beat, DoctorPracticeLocation, Holiday} and territory_value:
        territory = await resolve_single("territory", territory_value, Territory, "name", "code")
        if territory is not None:
            payload["territory_id"] = territory.id
    if model is DoctorPracticeLocation:
        doctor_value = row.get("doctor_code") or row.get("doctor")
        if doctor_value:
            doctor = await resolve_single("doctor", doctor_value, Doctor, "name", "doctor_code")
            if doctor is not None:
                payload["doctor_id"] = doctor.id
        hospital_value = row.get("hospital_code") or row.get("hospital")
        if hospital_value:
            hospital = await resolve_single("hospital", hospital_value, Hospital, "name", "hospital_code")
            if hospital is not None:
                payload["hospital_id"] = hospital.id
        retailer_value = row.get("retailer_code") or row.get("retailer")
        if retailer_value:
            retailer = await resolve_single("retailer", retailer_value, Retailer, "name", "retailer_code")
            if retailer is not None:
                payload["retailer_id"] = retailer.id
    if model is Competitor:
        product_value = row.get("product_code") or row.get("product")
        if product_value:
            product = await resolve_single("product", product_value, Product, "name", "sku")
            if product is not None:
                payload["product_id"] = product.id
        company_value = row.get("company_code") or row.get("company")
        if company_value:
            company = await resolve_single("company", company_value, Company, "name", "code")
            if company is not None:
                payload["company_master_id"] = company.id
    if model is Doctor:
        for field, code_field, lookup_model, attr_name in [
            ("degree", "degree_code", Degree, "name"),
            ("speciality", "speciality_code", Speciality, "name"),
            ("hospital", "hospital_code", Hospital, "name"),
        ]:
            relation_value = row.get(code_field) or row.get(field)
            if relation_value:
                resolved = await resolve_single(field, relation_value, lookup_model, attr_name)
                if resolved is not None:
                    payload[f"{field}_id"] = resolved.id
    return payload, errors


class ImportSummary(dict):
    pass


def preview_token_for_content(*, actor: User, master_key: str, content: str) -> str:
    payload = {
        "sub": str(actor.id),
        "type": "master_import_preview",
        "company_id": str(actor.company_id),
        "master_key": master_key,
        "content_sha": hashlib.sha256(content.encode("utf-8")).hexdigest(),
        "iat": utcnow(),
        "exp": utcnow() + timedelta(minutes=20),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def verify_preview_token(*, actor: User, master_key: str, content: str, token: str) -> None:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise ImportValidationError("Invalid preview token") from exc
    if payload.get("type") != "master_import_preview":
        raise ImportValidationError("Preview token type is invalid")
    if payload.get("sub") != str(actor.id) or payload.get("company_id") != str(actor.company_id):
        raise ImportValidationError("Preview token does not match the current user")
    if payload.get("master_key") != master_key:
        raise ImportValidationError("Preview token does not match this master")
    expected_sha = hashlib.sha256(content.encode("utf-8")).hexdigest()
    if payload.get("content_sha") != expected_sha:
        raise ImportValidationError("Preview token does not match the uploaded file")


def make_summary(total_rows: int, valid_rows: int, created: int, updated: int, skipped: int, failed: int, errors: list[dict[str, Any]], *, preview_token: str | None = None) -> ImportSummary:
    return ImportSummary(
        total_rows=total_rows,
        valid_rows=valid_rows,
        created=created,
        updated=updated,
        skipped=skipped,
        failed=failed,
        errors=errors,
        preview_token=preview_token,
    )


SUPPORTED_IMPORT_MODELS = {Product, Retailer, Competitor, Doctor, Hospital, Territory, Speciality, Degree, Company, Role}
