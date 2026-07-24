import pytest

from app.services import geo_service


def test_validate_latitude_accepts_boundary_values():
    assert geo_service.validate_latitude(-90) == -90
    assert geo_service.validate_latitude(90) == 90
    assert geo_service.validate_latitude("12.9716") == pytest.approx(12.9716)


def test_validate_latitude_rejects_out_of_range():
    with pytest.raises(ValueError):
        geo_service.validate_latitude(90.0001)
    with pytest.raises(ValueError):
        geo_service.validate_latitude(-91)


def test_validate_longitude_accepts_boundary_values():
    assert geo_service.validate_longitude(-180) == -180
    assert geo_service.validate_longitude(180) == 180


def test_validate_longitude_rejects_out_of_range():
    with pytest.raises(ValueError):
        geo_service.validate_longitude(180.5)
    with pytest.raises(ValueError):
        geo_service.validate_longitude(-200)


def test_validate_coordinates_rejects_non_numeric():
    with pytest.raises(ValueError):
        geo_service.validate_latitude("not-a-number")


def test_validate_accuracy_rejects_negative():
    assert geo_service.validate_accuracy_meters(0) == 0
    assert geo_service.validate_accuracy_meters(15.5) == 15.5
    with pytest.raises(ValueError):
        geo_service.validate_accuracy_meters(-1)


def test_validate_location_source_accepts_known_values():
    for source in ("gps", "network", "manual", "imported", "admin_corrected"):
        assert geo_service.validate_location_source(source.upper()) == source


def test_validate_location_source_rejects_unknown():
    with pytest.raises(ValueError):
        geo_service.validate_location_source("satellite")


def test_validate_verification_status_accepts_known_values():
    for status in ("unverified", "gps_verified", "manually_verified", "disputed"):
        assert geo_service.validate_verification_status(status) == status


def test_validate_verification_status_rejects_unknown():
    with pytest.raises(ValueError):
        geo_service.validate_verification_status("confirmed")


def test_haversine_distance_same_point_is_zero():
    assert geo_service.haversine_distance_meters(12.9716, 77.5946, 12.9716, 77.5946) == pytest.approx(0.0, abs=1e-6)


def test_haversine_distance_known_cities():
    # Bengaluru to Chennai is roughly 290 km as the crow flies.
    distance = geo_service.haversine_distance_meters(12.9716, 77.5946, 13.0827, 80.2707)
    assert 280_000 < distance < 300_000
