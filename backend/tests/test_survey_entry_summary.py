from datetime import datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo
from uuid import uuid4

from app.services.survey_entry_summary_service import _display_reference


IST = ZoneInfo("Asia/Kolkata")


def test_display_reference_prefers_persisted_reference_code():
    entry = SimpleNamespace(reference_code="RCPA-20260710-0005", created_at=datetime.now(tz=IST), id=uuid4())
    assert _display_reference(entry) == "RCPA-20260710-0005"


def test_display_reference_falls_back_to_created_date_and_id_fragment():
    created = datetime(2026, 7, 10, 10, 55, tzinfo=IST)
    entry = SimpleNamespace(reference_code=None, created_at=created, id=uuid4())
    value = _display_reference(entry)
    assert value.startswith("RCPA-20260710-")
