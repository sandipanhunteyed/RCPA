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


def test_bounding_box_contains_the_search_circle():
    lat, lon, radius = 22.5958, 88.3949, 3000  # Shyambazar, Kolkata North, 3km
    min_lat, max_lat, min_lon, max_lon = geo_service.bounding_box(lat, lon, radius)
    assert min_lat < lat < max_lat
    assert min_lon < lon < max_lon
    # A point right at the box's lat edge should be close to (but not much further than) the radius.
    edge_distance = geo_service.haversine_distance_meters(lat, lon, max_lat, lon)
    assert edge_distance == pytest.approx(radius, rel=0.02)


def test_bounding_box_widens_longitude_delta_near_poles():
    # Near the equator, box_lat_delta ~= box_lon_delta; near a pole, the box must widen in
    # longitude to still cover the same physical radius (meridians converge).
    equator_box = geo_service.bounding_box(0.0, 0.0, 5000)
    equator_lon_span = equator_box[3] - equator_box[2]
    polar_box = geo_service.bounding_box(85.0, 0.0, 5000)
    polar_lon_span = polar_box[3] - polar_box[2]
    assert polar_lon_span > equator_lon_span


def test_bounding_box_clamps_to_valid_lat_lon_range():
    min_lat, max_lat, min_lon, max_lon = geo_service.bounding_box(89.9, 179.9, 50_000)
    assert max_lat <= 90.0
    assert max_lon <= 180.0


def test_bounding_box_rejects_negative_radius():
    with pytest.raises(ValueError):
        geo_service.bounding_box(12.9716, 77.5946, -100)
