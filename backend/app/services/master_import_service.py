import csv
from io import StringIO
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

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

    area_value = row.get("area") or row.get("territory") or row.get("territory_id")
    if model is Territory:
        payload.setdefault("name", payload.get("area") or row.get("area") or row.get("territory") or payload.get("name"))
        if row.get("pincode"):
            payload["pincode"] = normalize_pincode(row.get("pincode"))
    elif model in {Retailer, Hospital, Doctor} and area_value:
        territory = await resolve_single("area", area_value, Territory, "area", None)
        if territory is not None:
            payload["territory_id"] = territory.id
    if model is Competitor and row.get("product"):
        product_value = row.get("product")
        product = await resolve_single("product", product_value, Product, "name", "sku")
        if product is not None:
            payload["product_id"] = product.id
    if model is Doctor:
        for field, lookup_model, attr_name in [
            ("degree", Degree, "name"),
            ("speciality", Speciality, "name"),
            ("hospital", Hospital, "name"),
        ]:
            if row.get(field):
                resolved = await resolve_single(field, row.get(field), lookup_model, attr_name)
                if resolved is not None:
                    payload[f"{field}_id"] = resolved.id
    return payload, errors


class ImportSummary(dict):
    pass


def make_summary(total_rows: int, valid_rows: int, created: int, updated: int, skipped: int, failed: int, errors: list[dict[str, Any]]) -> ImportSummary:
    return ImportSummary(
        total_rows=total_rows,
        valid_rows=valid_rows,
        created=created,
        updated=updated,
        skipped=skipped,
        failed=failed,
        errors=errors,
    )


SUPPORTED_IMPORT_MODELS = {Product, Retailer, Competitor, Doctor, Hospital, Territory, Speciality, Degree, Company, Role}
