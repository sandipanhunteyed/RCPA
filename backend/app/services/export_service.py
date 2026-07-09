import csv
import re
from io import BytesIO, StringIO
from typing import Iterable

from fastapi.responses import Response, StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

RCPA_COLUMN_KEYS = [
    "no",
    "retail_name",
    "retail_contact_no",
    "area",
    "competitor_1",
    "mrp_1",
    "competitor_2",
    "mrp_2",
    "competitor_3",
    "mrp_3",
    "new_dr_name",
    "speciality",
    "degree",
    "hospital_clinic_name",
]

RCPA_HEADERS = [
    "No",
    "Retail Name",
    "Retail Contact No",
    "Area",
    "Competitor 1",
    "MRP",
    "Competitor 2",
    "MRP",
    "Competitor 3",
    "MRP",
    "New Dr. Name",
    "Speciality",
    "Degree",
    "Hospital/Clinic Name",
]

RCPA_ROW_START = 5
RCPA_HEADER_ROW = 4
RCPA_TITLE_ROW = 2
DEFAULT_RCPA_ROWS = 40
SHEET_ALIASES = {"ABSOLVIT LC": "ABSOVIT LC"}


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
    return workbook_stream(wb, "survey-entries.xlsx")


def workbook_stream(wb: Workbook, filename: str) -> StreamingResponse:
    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def normalize_sheet_name(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def product_sheet_name(product_name: str) -> str:
    upper = product_name.upper().strip()
    return SHEET_ALIASES.get(upper, upper)[:31]


def value_by_key(entry, key: str):
    if key == "no":
        return None
    values = {value.field_key: value for value in entry.values}
    return _display_value(values.get(key))


def _style_rcpa_sheet(ws, product_name: str, target_rows: int) -> None:
    yellow = PatternFill("solid", fgColor="FFFF00")
    purple = PatternFill("solid", fgColor="B4A7D6")
    blue = PatternFill("solid", fgColor="9DC3E6")
    orange = PatternFill("solid", fgColor="F4B183")
    green = PatternFill("solid", fgColor="92D050")
    thin = Side(style="thin", color="000000")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells(start_row=RCPA_TITLE_ROW, start_column=2, end_row=RCPA_TITLE_ROW, end_column=3)
    title = ws.cell(RCPA_TITLE_ROW, 2, product_sheet_name(product_name))
    title.fill = green
    title.font = Font(bold=True, color="000000")
    title.alignment = Alignment(horizontal="center")

    widths = [7, 26, 18, 18, 18, 10, 18, 10, 18, 10, 20, 16, 14, 24]
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width

    for col_index, header in enumerate(RCPA_HEADERS, start=1):
        cell = ws.cell(RCPA_HEADER_ROW, col_index, header)
        cell.font = Font(bold=True, color="000000")
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border
        if col_index in {5, 6}:
            cell.fill = purple
        elif col_index in {7, 8}:
            cell.fill = blue
        elif col_index in {9, 10}:
            cell.fill = orange
        else:
            cell.fill = yellow
    ws.row_dimensions[RCPA_HEADER_ROW].height = 38

    for row in range(RCPA_ROW_START, RCPA_ROW_START + target_rows):
        for col in range(1, len(RCPA_HEADERS) + 1):
            cell = ws.cell(row, col)
            cell.border = border
            cell.alignment = Alignment(vertical="center")
        ws.cell(row, 1, row - RCPA_ROW_START + 1).font = Font(bold=True)

    ws.freeze_panes = "B5"


def rcpa_workbook_response(products: list, entries_by_product: dict, target_rows_by_product: dict | None = None, filename: str = "rcpa-survey-entries.xlsx") -> StreamingResponse:
    wb = Workbook()
    wb.remove(wb.active)
    for product in products:
        product_name = getattr(product, "name", "Product")
        target_rows = int((target_rows_by_product or {}).get(getattr(product, "id", None), DEFAULT_RCPA_ROWS) or DEFAULT_RCPA_ROWS)
        ws = wb.create_sheet(product_sheet_name(product_name))
        _style_rcpa_sheet(ws, product_name, target_rows)
        product_entries = list(entries_by_product.get(getattr(product, "id", None), []))
        for row_offset in range(target_rows):
            row_number = RCPA_ROW_START + row_offset
            entry = product_entries[row_offset] if row_offset < len(product_entries) else None
            for col_index, key in enumerate(RCPA_COLUMN_KEYS, start=1):
                if key == "no":
                    ws.cell(row_number, col_index, row_offset + 1)
                elif entry:
                    ws.cell(row_number, col_index, value_by_key(entry, key))
    return workbook_stream(wb, filename)


def parse_rcpa_workbook(file_bytes: bytes) -> dict[str, list[dict[str, object]]]:
    wb = load_workbook(BytesIO(file_bytes), data_only=True)
    parsed: dict[str, list[dict[str, object]]] = {}
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        header_row = RCPA_HEADER_ROW
        for row_number in range(1, min(ws.max_row, 12) + 1):
            row_values = [str(ws.cell(row_number, col).value or "").strip().lower() for col in range(1, len(RCPA_HEADERS) + 1)]
            if "retail name" in row_values and "competitor 1" in row_values:
                header_row = row_number
                break
        rows: list[dict[str, object]] = []
        for row_number in range(header_row + 1, ws.max_row + 1):
            values = [ws.cell(row_number, col).value for col in range(1, len(RCPA_COLUMN_KEYS) + 1)]
            if not any(value not in (None, "") for value in values[1:]):
                continue
            rows.append({key: values[index] for index, key in enumerate(RCPA_COLUMN_KEYS)})
        parsed[sheet_name] = rows
    return parsed

