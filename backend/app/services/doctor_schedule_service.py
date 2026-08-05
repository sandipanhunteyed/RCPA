"""Doctor Practice Schedule availability matching (Part 7).

No Company.timezone column exists in this codebase; "Asia/Kolkata" is the one timezone the
whole app already assumes everywhere else (e.g. Reminder.timezone's own default, and every
frontend date/time formatter uses `timeZone: "Asia/Kolkata"`), so it's used here as a fixed
constant rather than inventing a new per-company timezone setting this phase doesn't need.
"""

from datetime import datetime, time
from zoneinfo import ZoneInfo

from app.models.doctor_practice import DoctorPracticeSchedule

COMPANY_TIMEZONE = ZoneInfo("Asia/Kolkata")
WEEKDAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def local_now() -> datetime:
    return datetime.now(COMPANY_TIMEZONE)


def _format_time(value: time) -> str:
    return value.strftime("%I:%M %p").lstrip("0") or value.strftime("%I:%M %p")


def _format_range(start: time, end: time) -> str:
    return f"{_format_time(start)}–{_format_time(end)}"


def _active_today(schedule: DoctorPracticeSchedule, today) -> bool:
    if not schedule.is_active or schedule.is_deleted:
        return False
    if schedule.valid_from and schedule.valid_from > today:
        return False
    if schedule.valid_to and schedule.valid_to < today:
        return False
    return True


class ScheduleAvailability:
    __slots__ = ("available_now", "subtitle", "next_schedule_text")

    def __init__(self, available_now: bool, subtitle: str, next_schedule_text: str) -> None:
        self.available_now = available_now
        self.subtitle = subtitle
        self.next_schedule_text = next_schedule_text


def evaluate_schedule(schedules: list[DoctorPracticeSchedule], *, now: datetime | None = None) -> ScheduleAvailability:
    """Never falsely marks a location with no configured schedule as available -- callers that
    check `available_now_only` must treat a location with no active schedules as unavailable,
    not as "always open"."""
    now = now or local_now()
    today = now.date()
    today_weekday = now.weekday()
    current_time = now.time()

    active = [s for s in schedules if _active_today(s, today)]
    if not active:
        return ScheduleAvailability(False, "Schedule not configured", "Schedule not configured")

    for schedule in active:
        if schedule.day_of_week == today_weekday and schedule.start_time <= current_time < schedule.end_time:
            text = f"Available now, {_format_range(schedule.start_time, schedule.end_time)}"
            return ScheduleAvailability(True, text, f"Today, {_format_range(schedule.start_time, schedule.end_time)}")

    todays_later = sorted(
        (s for s in active if s.day_of_week == today_weekday and s.start_time > current_time),
        key=lambda s: s.start_time,
    )
    if todays_later:
        schedule = todays_later[0]
        text = f"Today, {_format_range(schedule.start_time, schedule.end_time)}"
        return ScheduleAvailability(False, text, text)

    for offset in range(1, 8):
        candidate_weekday = (today_weekday + offset) % 7
        day_schedules = sorted((s for s in active if s.day_of_week == candidate_weekday), key=lambda s: s.start_time)
        if day_schedules:
            schedule = day_schedules[0]
            day_label = "Tomorrow" if offset == 1 else WEEKDAY_LABELS[candidate_weekday]
            text = f"{day_label}, {_format_range(schedule.start_time, schedule.end_time)}"
            return ScheduleAvailability(False, text, text)

    return ScheduleAvailability(False, "Schedule not configured", "Schedule not configured")
