from datetime import date, datetime, time

from app.models.doctor_practice import DoctorPracticeSchedule
from app.services.doctor_schedule_service import COMPANY_TIMEZONE, evaluate_schedule


def _schedule(day_of_week: int, start: str, end: str, *, is_active: bool = True, is_deleted: bool = False, valid_from: date | None = None, valid_to: date | None = None) -> DoctorPracticeSchedule:
    return DoctorPracticeSchedule(
        day_of_week=day_of_week,
        start_time=time.fromisoformat(start),
        end_time=time.fromisoformat(end),
        is_active=is_active,
        is_deleted=is_deleted,
        valid_from=valid_from,
        valid_to=valid_to,
    )


def _at(year, month, day, hour, minute, weekday_check=None) -> datetime:
    moment = datetime(year, month, day, hour, minute, tzinfo=COMPANY_TIMEZONE)
    if weekday_check is not None:
        assert moment.weekday() == weekday_check
    return moment


def test_available_now_when_current_time_is_inside_a_schedule_window():
    # 2026-08-05 is a Wednesday (day_of_week=2).
    now = _at(2026, 8, 5, 10, 30, weekday_check=2)
    schedules = [_schedule(2, "10:00", "12:00")]
    result = evaluate_schedule(schedules, now=now)
    assert result.available_now is True
    assert "Available now" in result.subtitle
    assert "10:00" in result.next_schedule_text and "12:00" in result.next_schedule_text


def test_not_available_before_or_after_the_window_same_day():
    schedules = [_schedule(2, "10:00", "12:00")]
    before = evaluate_schedule(schedules, now=_at(2026, 8, 5, 9, 0, weekday_check=2))
    after = evaluate_schedule(schedules, now=_at(2026, 8, 5, 16, 0, weekday_check=2))
    assert before.available_now is False
    assert before.next_schedule_text == "Today, 10:00 AM–12:00 PM"
    assert after.available_now is False
    assert "Schedule not configured" not in after.next_schedule_text  # rolls to next configured day


def test_no_active_schedules_reports_not_configured_and_never_available():
    result = evaluate_schedule([], now=_at(2026, 8, 5, 10, 30, weekday_check=2))
    assert result.available_now is False
    assert result.next_schedule_text == "Schedule not configured"

    inactive_only = evaluate_schedule([_schedule(2, "10:00", "12:00", is_active=False)], now=_at(2026, 8, 5, 10, 30, weekday_check=2))
    assert inactive_only.available_now is False
    assert inactive_only.next_schedule_text == "Schedule not configured"


def test_next_schedule_rolls_forward_to_a_future_day_when_today_has_none():
    # Apollo Hospital OPD pattern: only Wednesday 4-7pm configured; checking on a Monday.
    schedules = [_schedule(2, "16:00", "19:00")]  # Wednesday
    monday = _at(2026, 8, 3, 9, 0, weekday_check=0)
    result = evaluate_schedule(schedules, now=monday)
    assert result.available_now is False
    assert "Wednesday" in result.next_schedule_text
    assert "4:00 PM" in result.next_schedule_text or "04:00 PM" in result.next_schedule_text


def test_expired_valid_to_schedule_is_ignored():
    schedules = [_schedule(2, "10:00", "12:00", valid_to=date(2026, 1, 1))]
    result = evaluate_schedule(schedules, now=_at(2026, 8, 5, 10, 30, weekday_check=2))
    assert result.available_now is False
    assert result.next_schedule_text == "Schedule not configured"


def test_future_valid_from_schedule_is_ignored_until_it_starts():
    schedules = [_schedule(2, "10:00", "12:00", valid_from=date(2030, 1, 1))]
    result = evaluate_schedule(schedules, now=_at(2026, 8, 5, 10, 30, weekday_check=2))
    assert result.available_now is False
    assert result.next_schedule_text == "Schedule not configured"


def test_two_locations_for_same_doctor_are_evaluated_independently():
    # City Care Clinic (10am-12pm) vs Apollo Hospital OPD (4pm-7pm) on the same Wednesday --
    # confirms multiple locations for one doctor don't collapse into a single availability.
    now = _at(2026, 8, 5, 10, 30, weekday_check=2)
    city_care = evaluate_schedule([_schedule(2, "10:00", "12:00")], now=now)
    apollo = evaluate_schedule([_schedule(2, "16:00", "19:00")], now=now)
    assert city_care.available_now is True
    assert apollo.available_now is False
