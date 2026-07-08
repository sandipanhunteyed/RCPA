import csv
from io import BytesIO, StringIO
from typing import Iterable

from fastapi.responses import Response, StreamingResponse
from openpyxl import Workbook


def _display_value(value):
    if not value:
        return None
    if getattr(value, "value_number", None) is not None:
        return value.value_number
    if getattr(value, "value_json", None) is not None:
        return value.value_json
    return getattr(value, "value_text", None)


def entries_to_rows(entries: Iterable, template_fields: list) -> list[dict]:
    rows = []
    ordered = sorted(template_fields, key=lambda field: field.sort_order)
    for index, entry in enumerate(entries, start=1):
        row = {"No": index, "Status": entry.status.value, "GPS Lat": entry.gps_lat, "GPS Lng": entry.gps_lng}
        values = {value.field_key: value for value in entry.values}
        seen: dict[str, int] = {}
        for field in ordered:
            label = field.label
            seen[label] = seen.get(label, 0) + 1
            key = label if seen[label] == 1 else f"{label} ({seen[label]})"
            row[key] = _display_value(values.get(field.field_key))
        rows.append(row)
    return rows


def entries_to_table(entries: Iterable, template_fields: list) -> tuple[list[str], list[list]]:
    ordered = sorted(template_fields, key=lambda field: field.sort_order)
    headers = ["No", "Status", "GPS Lat", "GPS Lng", *[field.label for field in ordered]]
    rows = []
    for index, entry in enumerate(entries, start=1):
        values = {value.field_key: value for value in entry.values}
        rows.append([index, entry.status.value, entry.gps_lat, entry.gps_lng, *[_display_value(values.get(field.field_key)) for field in ordered]])
    return headers, rows


def csv_response(rows: list[dict]) -> Response:
    buffer = StringIO()
    fieldnames = list(rows[0].keys()) if rows else ["No"]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(rows)
    return Response(buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=survey-entries.csv"})


def csv_table_response(headers: list[str], rows: list[list]) -> Response:
    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    writer.writerows(rows)
    return Response(buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=survey-entries.csv"})


def xlsx_response(rows: list[dict]) -> StreamingResponse:
    headers = list(rows[0].keys()) if rows else ["No"]
    values = [[row.get(header) for header in headers] for row in rows]
    return xlsx_table_response(headers, values)


def xlsx_table_response(headers: list[str], rows: list[list]) -> StreamingResponse:
    wb = Workbook()
    ws = wb.active
    ws.title = "RCPA"
    ws.append(headers)
    for row in rows:
        ws.append(row)
    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return StreamingResponse(buffer, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": "attachment; filename=survey-entries.xlsx"})