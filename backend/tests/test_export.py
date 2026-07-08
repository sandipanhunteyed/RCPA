from decimal import Decimal
from enum import Enum
from types import SimpleNamespace

from app.services.export_service import csv_response, entries_to_rows, xlsx_response


class Status(Enum):
    DRAFT = "draft"


def test_export_generates_template_columns():
    field = SimpleNamespace(field_key="retail_name", label="Retail Name", sort_order=1)
    value = SimpleNamespace(field_key="retail_name", value_text="Apollo", value_number=None)
    entry = SimpleNamespace(status=Status.DRAFT, gps_lat=None, gps_lng=None, values=[value])
    rows = entries_to_rows([entry], [field])
    assert rows[0]["Retail Name"] == "Apollo"
    csv = csv_response(rows)
    assert "Retail Name" in csv.body.decode()
    xlsx = xlsx_response(rows)
    assert xlsx.media_type.endswith("spreadsheetml.sheet")
