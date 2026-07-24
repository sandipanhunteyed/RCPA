"""Reusable GPS/coordinate utilities.

Utility methods only -- no Retailer Visit or check-in/check-out logic lives here.
Every validator raises plain ValueError so it can be reused from Pydantic
field_validators as well as plain service code, matching the existing
normalize_pincode / normalize_indian_phone convention in master_csv_service.
"""

import math
from typing import Any

EARTH_RADIUS_METERS = 6_371_000.0

VALID_LOCATION_SOURCES = {"gps", "network", "manual", "imported", "admin_corrected"}
VALID_VERIFICATION_STATUSES = {"unverified", "gps_verified", "manually_verified", "disputed"}
VALID_PERMISSION_STATES = {"granted", "denied", "unavailable", "prompt"}


def _to_float(value: Any, label: str) -> float:
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a number") from exc


def validate_latitude(value: Any) -> float:
    latitude = _to_float(value, "Latitude")
    if latitude < -90 or latitude > 90:
        raise ValueError("Latitude must be between -90 and 90")
    return latitude


def validate_longitude(value: Any) -> float:
    longitude = _to_float(value, "Longitude")
    if longitude < -180 or longitude > 180:
        raise ValueError("Longitude must be between -180 and 180")
    return longitude


def validate_coordinates(latitude: Any, longitude: Any) -> tuple[float, float]:
    return validate_latitude(latitude), validate_longitude(longitude)


def validate_accuracy_meters(value: Any) -> float:
    accuracy = _to_float(value, "Accuracy")
    if accuracy < 0:
        raise ValueError("Accuracy must be greater than or equal to 0")
    return accuracy


def validate_location_source(value: Any) -> str:
    text = str(value or "").strip().lower()
    if text not in VALID_LOCATION_SOURCES:
        raise ValueError(f"location_source must be one of {sorted(VALID_LOCATION_SOURCES)}")
    return text


def validate_verification_status(value: Any) -> str:
    text = str(value or "").strip().lower()
    if text not in VALID_VERIFICATION_STATUSES:
        raise ValueError(f"location_verification_status must be one of {sorted(VALID_VERIFICATION_STATUSES)}")
    return text


def validate_permission_state(value: Any) -> str:
    text = str(value or "").strip().lower()
    if text not in VALID_PERMISSION_STATES:
        raise ValueError(f"permission_state must be one of {sorted(VALID_PERMISSION_STATES)}")
    return text


def haversine_distance_meters(lat1: Any, lon1: Any, lat2: Any, lon2: Any) -> float:
    """Great-circle distance between two coordinates, in meters."""
    latitude1, longitude1 = validate_coordinates(lat1, lon1)
    latitude2, longitude2 = validate_coordinates(lat2, lon2)
    phi1, phi2 = math.radians(latitude1), math.radians(latitude2)
    d_phi = math.radians(latitude2 - latitude1)
    d_lambda = math.radians(longitude2 - longitude1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return EARTH_RADIUS_METERS * c
